<script lang="ts">
  import * as Sidebar from './ui/sidebar/index.js'
  import { useSidebar } from './ui/sidebar/index.js'

  import Check from '@lucide/svelte/icons/check'
  import Download from '@lucide/svelte/icons/download'
  import House from '@lucide/svelte/icons/house'
  import ListTodo from '@lucide/svelte/icons/list-todo'
  import Settings from '@lucide/svelte/icons/settings'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import Upload from '@lucide/svelte/icons/upload'
  import Plus from '@lucide/svelte/icons/plus'
  import Sortable, { type SortableEvent } from 'sortablejs'
  import { nanoid } from 'nanoid'

  import { router } from '$stores/router'
  import { removeDrawer } from '$stores/remove-drawer.svelte'
  import { createDrawer } from '$stores/create-drawer.svelte'
  import { setListOrder } from '$src/lib/core'
  import { isListItem, isStaple } from '$src/lib/core/types'

  import { getPagePath, openPage } from '@nanostores/router'
  import { type AutomergeDocumentStore } from '@automerge/automerge-repo-svelte-store'
  import type { Notebook } from '$src/lib/core/types.js'
  import { toast } from 'svelte-sonner'
  import {
    isQuantityUnit,
    normalizeItemName
  } from '$src/lib/core/quantity'

  type SavePickerWindow = Window & {
    showSaveFilePicker?: (options?: {
      suggestedName?: string
      types?: Array<{
        description?: string
        accept: Record<string, string[]>
      }>
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: string) => Promise<void>
        close: () => Promise<void>
      }>
    }>
  }

  type OpenPickerWindow = Window & {
    showOpenFilePicker?: (options?: {
      multiple?: boolean
      types?: Array<{
        description?: string
        accept: Record<string, string[]>
      }>
    }) => Promise<Array<{ getFile: () => Promise<File> }>>
  }

  interface Props {
    notebook: AutomergeDocumentStore<Notebook> | null
  }
  const { notebook }: Props = $props()

  let sidebar = useSidebar()
  let appVersion = $state(__APP_VERSION__)
  let listsMenuEl = $state<HTMLUListElement | null>(null)

  function toggleSidebarIfMobile() {
    if (sidebar.isMobile) {
      sidebar.toggle()
      // Minimal patch: restore pointer events to html/body after sidebar closes
      setTimeout(() => {
        document.documentElement.style.pointerEvents = '';
        document.body.style.pointerEvents = '';
      }, 300);
    }
  }
  function onCreate() {
    toggleSidebarIfMobile()
    createDrawer.open()
  }
  function onRemove(id: string, name: string) {
    removeDrawer.list = { id, name }
    toggleSidebarIfMobile()
    removeDrawer.open()
  }

  function goMain(event: MouseEvent) {
    event.preventDefault()
    openPage(router, 'main')
    toggleSidebarIfMobile()
  }

  async function saveNotebook() {
    try {
      if (!notebook) {
        throw new Error('Active notebook data is not ready yet')
      }

      const notebookData = notebook.handle.doc()
      if (!notebookData) {
        throw new Error('Active notebook data is not ready yet')
      }

      const staples = notebookData.globalOrder
        .filter(id => isStaple(notebookData.items[id]))
        .map(id => ({
          text: notebookData.items[id].text,
          inCart: notebookData.items[id].inCart,
          purchased: notebookData.items[id].purchased,
          ...(notebookData.items[id].quantityUnit
            ? { quantityUnit: notebookData.items[id].quantityUnit }
            : {}),
          ...(notebookData.items[id].inCart && notebookData.items[id].quantity
            ? { quantity: notebookData.items[id].quantity }
            : {})
        }))

      const lists = notebookData.specials.order.map(listId => {
        const name = notebookData.specials.lists[listId]?.name ?? 'Unnamed List'
        const items = notebookData.globalOrder
          .filter(id => isListItem(notebookData.items[id], listId))
          .map(id => ({
            text: notebookData.items[id].text,
            inCart: notebookData.items[id].inCart,
            purchased: notebookData.items[id].purchased,
            ...(notebookData.items[id].quantityUnit
              ? { quantityUnit: notebookData.items[id].quantityUnit }
              : {}),
            ...(notebookData.items[id].inCart && notebookData.items[id].quantity
              ? { quantity: notebookData.items[id].quantity }
              : {})
          }))

        return {
          name,
          items
        }
      })

      const payload = {
        staples,
        lists,
        quantityUnitPreferences: notebookData.quantityUnitPreferences
      }

      const fileName = 'checked-notebook.json'
      const contents = JSON.stringify(payload, null, 2)

      const win = window as SavePickerWindow
      if (typeof win.showSaveFilePicker === 'function') {
        const handle = await win.showSaveFilePicker({
          suggestedName: fileName,
          types: [
            {
              description: 'JSON Files',
              accept: {
                'application/json': ['.json']
              }
            }
          ]
        })

        const writable = await handle.createWritable()
        await writable.write(contents)
        await writable.close()
      } else {
        const blob = new Blob([contents], { type: 'application/json' })
        const blobUrl = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = blobUrl
        link.download = fileName
        link.click()
        URL.revokeObjectURL(blobUrl)
      }

      toast.success('Notebook exported successfully')
    } catch (error: unknown) {
      if ((error as DOMException)?.name === 'AbortError') {
        return
      }

      toast.error(
        `Save notebook failed: ${(error as Error)?.message || 'Unknown error'}`
      )
    }
  }

  async function importNotebook() {
    try {
      if (!notebook) {
        throw new Error('Active notebook data is not ready yet')
      }

      const contents = await selectImportFileContents()
      if (!contents) {
        return
      }

      // Accept both the current export field (`lists`) and the older
      // field name (`specialLists`) so backups made before this rename
      // still import correctly.
      const parsed = JSON.parse(contents) as {
        staples?: unknown
        lists?: unknown
        specialLists?: unknown
        quantityUnitPreferences?: unknown
      }

      if (!Array.isArray(parsed.staples)) {
        throw new Error('Import file is missing a valid staples array')
      }

      const rawLists = Array.isArray(parsed.lists) ? parsed.lists : parsed.specialLists
      if (!Array.isArray(rawLists)) {
        throw new Error('Import file is missing a valid lists array')
      }

      let importedStaplesCount = 0
      let importedListItemsCount = 0
      let importedListsCount = 0

      notebook.change(doc => {
        if (
          parsed.quantityUnitPreferences &&
          typeof parsed.quantityUnitPreferences === 'object' &&
          !Array.isArray(parsed.quantityUnitPreferences)
        ) {
          doc.quantityUnitPreferences ??= {}
          for (const [name, unit] of Object.entries(parsed.quantityUnitPreferences)) {
            const normalizedName = normalizeItemName(name)
            if (normalizedName && isQuantityUnit(unit)) {
              doc.quantityUnitPreferences[normalizedName] = unit
            }
          }
        }

        for (const rawStaple of parsed.staples as Array<Record<string, unknown>>) {
          if (!rawStaple || typeof rawStaple.text !== 'string') continue

          const id = nanoid()
          doc.items[id] = {
            text: rawStaple.text,
            inCart: Boolean(rawStaple.inCart),
            purchased: Boolean(rawStaple.purchased),
            kind: 'staple',
            ...(isQuantityUnit(rawStaple.quantityUnit)
              ? { quantityUnit: rawStaple.quantityUnit }
              : {}),
            ...(Boolean(rawStaple.inCart) &&
            typeof rawStaple.quantity === 'number' &&
            Number.isFinite(rawStaple.quantity) &&
            rawStaple.quantity > 0 &&
            rawStaple.quantity !== 1
              ? { quantity: rawStaple.quantity }
              : {})
          }
          doc.globalOrder.push(id)
          importedStaplesCount += 1
        }

        for (const rawList of rawLists as Array<Record<string, unknown>>) {
          if (!rawList || typeof rawList.name !== 'string') continue

          const listId = nanoid()
          doc.specials.lists[listId] = {
            name: rawList.name || 'Imported List'
          }
          doc.specials.order.push(listId)
          importedListsCount += 1

          const rawItems = Array.isArray(rawList.items)
            ? (rawList.items as Array<Record<string, unknown>>)
            : []

          for (const rawItem of rawItems) {
            if (!rawItem || typeof rawItem.text !== 'string') continue

            const id = nanoid()
            doc.items[id] = {
              text: rawItem.text,
              inCart: Boolean(rawItem.inCart),
              purchased: Boolean(rawItem.purchased),
              kind: 'inList',
              specialId: listId,
              ...(isQuantityUnit(rawItem.quantityUnit)
                ? { quantityUnit: rawItem.quantityUnit }
                : {}),
              ...(Boolean(rawItem.inCart) &&
              typeof rawItem.quantity === 'number' &&
              Number.isFinite(rawItem.quantity) &&
              rawItem.quantity > 0 &&
              rawItem.quantity !== 1
                ? { quantity: rawItem.quantity }
                : {})
            }
            doc.globalOrder.push(id)
            importedListItemsCount += 1
          }
        }
      })

      toast.success('Notebook imported successfully', {
        description: `${importedStaplesCount} staples, ${importedListsCount} lists, ${importedListItemsCount} list items`
      })
    } catch (error: unknown) {
      if ((error as DOMException)?.name === 'AbortError') {
        return
      }

      toast.error(
        `Import notebook failed: ${(error as Error)?.message || 'Unknown error'}`
      )
    }
  }

  async function selectImportFileContents(): Promise<string | null> {
    const win = window as OpenPickerWindow
    if (typeof win.showOpenFilePicker === 'function') {
      const [handle] = await win.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'JSON Files',
            accept: {
              'application/json': ['.json']
            }
          }
        ]
      })

      const file = await handle.getFile()
      return file.text()
    }

    return new Promise((resolve, reject) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.json,application/json'

      input.onchange = async () => {
        try {
          const file = input.files?.[0]
          if (!file) {
            resolve(null)
            return
          }

          resolve(await file.text())
        } catch (error) {
          reject(error)
        }
      }

      input.click()
    })
  }

  const listSortOptions: Sortable.SortableOptions = {
    animation: 150,
    swapThreshold: 0.5,
    draggable: '[data-list-id]',
    delay: 80,
    delayOnTouchOnly: true,
    onEnd: handleListSort
  }

  function handleListSort(event: SortableEvent) {
    const { oldIndex, newIndex } = event
    if (typeof oldIndex !== 'number' || typeof newIndex !== 'number') return
    if (!listsMenuEl) return

    const orderedIds = Array.from(
      listsMenuEl.querySelectorAll('[data-list-id]')
    )
      .map(node => (node as HTMLElement).dataset.listId)
      .filter((id): id is string => Boolean(id))

    notebook?.change(doc => {
      setListOrder(doc, orderedIds)
    })
  }

  $effect(() => {
    if (!listsMenuEl) return

    const sortable = Sortable.create(listsMenuEl, listSortOptions)
    return () => sortable.destroy()
  })
</script>


  <Sidebar.Root class="border-r-0" variant="inset">
    {#if $notebook}
    <Sidebar.Header class="pt-safe">
      <Sidebar.Menu>
        <!-- Logo -->
        <Sidebar.MenuItem>
          <Sidebar.MenuButton size="lg">
            {#snippet child({ props })}
              <a href="##" {...props}>
                <div
                  class="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg"
                >
                  <Check class="size-6" style="color: var(--highlight-color); stroke-width: 5;" />
                </div>
                <div class="grid flex-1 text-left text-sm leading-tight">
                  <span class="truncate font-semibold">Checked</span>
                  <span class="truncate text-xs">{appVersion}</span>
                </div>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>

        <!-- Home -->
        <Sidebar.MenuItem>
          <Sidebar.MenuButton size="lg" isActive={$router?.route === 'main'}>
            {#snippet child({ props })}
              <a href={getPagePath(router, 'main')} onclick={goMain} {...props}>
                <House />
                <span class="truncate leading-tight">List</span>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>

        <!-- Staples -->
        <Sidebar.MenuItem>
          <Sidebar.MenuButton size="lg" isActive={$router?.route === 'staples'}>
            {#snippet child({ props })}
              <a href={getPagePath(router, 'staples')} onclick={toggleSidebarIfMobile} {...props}>
                <ListTodo />
                <span class="truncate leading-tight">Common items</span>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      </Sidebar.Menu>
    </Sidebar.Header>

    <!-- Lists -->
    <Sidebar.Content>
      <Sidebar.Group>
        <Sidebar.GroupLabel>Lists</Sidebar.GroupLabel>
        <Sidebar.GroupAction title="Add List" onclick={onCreate}>
          <Plus />
        </Sidebar.GroupAction>
        <Sidebar.GroupContent>
          <Sidebar.Menu bind:ref={listsMenuEl}>
            {#if $notebook}
              {@const lists = $notebook.specials.order}
              {#if lists.length > 0}
                {#each lists as listId (listId)}
                  {@const listName = $notebook.specials.lists[listId].name}
                  <Sidebar.MenuItem data-list-id={listId}>
                    <Sidebar.MenuButton
                      size="lg"
                      onclick={toggleSidebarIfMobile}
                      isActive={$router?.route == 'list' &&
                        $router.params.id == listId}
                    >
                      {#snippet child({ props })}
                        <a
                          href={getPagePath(router, 'list', { id: listId })}
                          {...props}
                        >
                          <ListTodo />
                          <span class="truncate leading-tight">{listName}</span>
                        </a>
                      {/snippet}
                    </Sidebar.MenuButton>

                    <Sidebar.MenuAction
                      title="Remove List"
                      onclick={() => onRemove(String(listId), listName)}
                    >
                      <Trash2 />
                    </Sidebar.MenuAction>
                  </Sidebar.MenuItem>
                {/each}
              {:else}
                <Sidebar.MenuItem
                  class="text-sidebar-foreground/65 text-center text-xs italic leading-10"
                >
                  No lists yet
                </Sidebar.MenuItem>
              {/if}
            {/if}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    </Sidebar.Content>
    <Sidebar.Footer class="mb-5">
      <Sidebar.Menu>
        <Sidebar.MenuItem>
          <Sidebar.MenuButton size="lg" onclick={saveNotebook}>
            <Download />
            <span class="truncate leading-tight">Save Notebook</span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
        <Sidebar.MenuItem>
          <Sidebar.MenuButton size="lg" onclick={importNotebook}>
            <Upload />
            <span class="truncate leading-tight">Import Notebook</span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
        <Sidebar.MenuItem>
          <Sidebar.MenuButton size="lg" onclick={toggleSidebarIfMobile}>
            {#snippet child({ props })}
              <a href={getPagePath(router, 'settings')} {...props}>
                <Settings />
                <span class="truncate leading-tight">Settings</span>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      </Sidebar.Menu>
    </Sidebar.Footer>
  {/if}
  </Sidebar.Root>

