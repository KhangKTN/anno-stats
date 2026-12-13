// ==========================================
// DOM ELEMENTS
// ==========================================
const currentTaskLine = document.getElementById('current-task-line')
const currentTaskMeta = document.getElementById('current-task-meta')

const taskTableBody = document.getElementById('task-table-body')
const taskTotal = document.getElementById('task-total')

const lastUpdated = document.getElementById('last-updated')
const refreshButton = document.getElementById('refresh-button')
const themeToggle = document.getElementById('theme-toggle')

const taskSearch = document.getElementById('task-search')
const clearSearchBtn = document.getElementById('clear-search')
const delTaskBtn = document.getElementById('btn-delete-task')

const OBJ_PRICE = 440

let taskList = []
let selectedTasks = new Set()

// ==========================================
// FORMATTERS
// ==========================================
const numberFormatter = new Intl.NumberFormat('vi-VN')

function formatNumber(value) {
    return numberFormatter.format(value)
}

function formatDate(value) {
    if (!value) return '—'

    const date = new Date(value)

    if (Number.isNaN(date.getTime())) {
        return '—'
    }

    return new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'Asia/Ho_Chi_Minh'
    }).format(date)
}

function calcMoney(objCount) {
    return formatNumber(objCount * OBJ_PRICE) + ' ₫'
}

// ==========================================
// CALCULATE TOTAL OBJECTS OF TASK
// ==========================================
function getTotalObjectOfTask(task) {
    if (!Array.isArray(task.frames)) {
        return 0
    }

    return task.frames.reduce((sum, frame) => {
        const totalObj = Number(frame.annotationCount)

        if (!Number.isFinite(totalObj) || totalObj < 0) {
            return sum
        }

        return sum + totalObj
    }, 0)
}

// ==========================================
// GET CURRENT TASK ID
// Lollow tab is opening
// ==========================================
async function getCurrentTaskId() {
    const tabs = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true
    })

    const currentTab = tabs[0]

    if (currentTab?.id === undefined) {
        return null
    }

    const sessionKey = `task:${currentTab.id}`
    const result = await chrome.storage.session.get(sessionKey)

    return result[sessionKey]?.taskId ?? null
}

// ==========================================
// CREATE TABLE CELL
// Use textContent to avoid insert HTML from date
// ==========================================
function createCell(value, className = '') {
    const td = document.createElement('td')

    if (['string', 'number'].includes(typeof value)) {
        td.className = `px-2 py-3 text-xs text-[#684381] dark:text-[#D2C3DF] ${className}`
        td.textContent = value
    } else {
        td.className = 'pl-2 m-auto flex justify-center items-center'
        td.appendChild(value)
    }

    return td
}

// ==========================================
// CREATE CHECKBOX
// ==========================================
function createCheckbox(taskId) {
    // Init CSS check icon
    if (!document.getElementById('task-checkbox-style')) {
        const style = document.createElement('style')

        style.id = 'task-checkbox-style'
        style.textContent = `
        .task-checkbox:checked {
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='m3 8 3.5 3.5L13 5' stroke='%23fff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
            background-position: center;
            background-repeat: no-repeat;
            background-size: 14px 14px;
        }`

        document.head.appendChild(style)
    }

    // Create checkbox
    const checkbox = document.createElement('input')

    checkbox.type = 'checkbox'
    checkbox.className = [
        'task-checkbox size-4 shrink-0',
        'appearance-none rounded-sm',
        'border border-[#526173]',
        'bg-transparent shadow-xs',
        'cursor-pointer',
        'transition-all duration-200',
        'checked:border-[#b9a3d6]',
        'checked:bg-[#684381]',
        'focus:outline-none',
        'focus:ring-2 focus:ring-[#b9a3d6]/40',
        'disabled:opacity-40',
        'disabled:pointer-events-none'
    ].join(' ')

    checkbox.dataset.taskId = taskId
    if (selectedTasks.has(taskId)) {
        checkbox.checked = true
    }

    checkbox.addEventListener('change', checkboxEvent)

    return checkbox
}

function checkboxEvent(e) {
    const taskId = e.target.dataset.taskId

    if (e.target.checked) {
        selectedTasks.add(taskId)
    } else {
        selectedTasks.delete(taskId)
    }

    delTaskBtn.disabled = selectedTasks.size === 0
    updateTaskTotalInfo()
}

function updateTaskTotalInfo() {
    if (selectedTasks.size > 0) {
        const totalObj = taskList.reduce((total, task) => {
            return selectedTasks.has(task.taskId) ? total + getTotalObjectOfTask(task) : total
        }, 0)
        taskTotal.textContent = `${selectedTasks.size} selected • ${formatNumber(totalObj)} Obj • ${calcMoney(totalObj)}`
        return
    }

    const searchKeyword = taskSearch.value.trim().toLowerCase()

    let filteredTasks = [...taskList]
    if (searchKeyword.length) {
        filteredTasks = taskList.filter((task) => {
            const taskId = String(task.taskId || '').toLowerCase()
            return taskId.includes(searchKeyword)
        })
    }

    const totalObj = filteredTasks.reduce((total, task) => {
        return total + getTotalObjectOfTask(task)
    }, 0)
    taskTotal.textContent = `${filteredTasks.length} Task • ${formatNumber(totalObj)} Obj • ${calcMoney(totalObj)}`
}

// ==========================================
// RENDER CURRENT TASK
// ==========================================
function renderCurrentTask(taskId, task) {
    if (!taskId) {
        currentTaskLine.textContent = `Chưa có Task đang làm.`
        currentTaskMeta.textContent = 'Chưa phát hiện Task trong tab hiện tại.'

        return
    }

    if (!task) {
        currentTaskLine.textContent = `${taskId}: 0 Object.`
        currentTaskMeta.textContent = 'Đang chờ dữ liệu frame đầu tiên.'

        return
    }

    const totalObj = getTotalObjectOfTask(task)
    const savedFrames = Array.isArray(task.frames) ? task.frames.length : 0
    const totalFrames = Number(task.totalFrames) || 0

    currentTaskLine.textContent = `${taskId}: ${formatNumber(totalObj)} Object (~ ${formatNumber(totalObj * 450)} ₫)`

    if (totalFrames > 0) {
        const listTaskErr = task.frames.filter((t) => t.annotationCount === 0).map((t) => t.frameId)
        const countTaskErr = listTaskErr.length
        let messageErr = ''
        if (countTaskErr > 0) {
            if (countTaskErr === totalFrames) {
                messageErr = ` | ${countTaskErr} task error.`
            } else {
                messageErr = ` | ${countTaskErr} frame(s) error: ${listTaskErr.join(', ')}.`
            }
        }
        currentTaskMeta.textContent = `Đã ghi nhận ${savedFrames}/${totalFrames} frame ${messageErr}`
        // if (savedFrames === totalFrames) {
        //     currentTaskMeta.parentElement.querySelector('svg').removeAttribute('hidden')
        // }
    } else {
        currentTaskMeta.textContent = `Đã ghi nhận ${savedFrames} frame`
    }
}

// ==========================================
// RENDER TASK TABLE
// ==========================================
function renderTaskTable() {
    const keyword = taskSearch.value.trim().toLowerCase()

    const filteredTasks = taskList.filter((task) => {
        const taskId = String(task.taskId || '').toLowerCase()
        return taskId.includes(keyword) || formatDate(task.createdAt).includes(keyword)
    })

    taskTableBody.replaceChildren()

    if (filteredTasks.length === 0) {
        const tr = document.createElement('tr')
        const td = document.createElement('td')

        tr.className = 'flex'
        td.className = 'py-8 text-center text-sm text-[#A397AD] w-full'
        td.textContent = 'Chưa có dữ liệu thống kê.'

        tr.appendChild(td)
        taskTableBody.appendChild(tr)

        return
    }

    // Sort last task
    filteredTasks.sort((a, b) => {
        const dateA = Date.parse(a.createdAt || '') || 0
        const dateB = Date.parse(b.createdAt || '') || 0

        return dateB - dateA
    })

    const fragment = document.createDocumentFragment()
    let allTaskObj = 0

    filteredTasks.forEach((task) => {
        const tr = document.createElement('tr')

        // Row white - gray like macOS
        tr.className = [
            'border-t',
            'border-[#EEEAF1]',
            'dark:border-[#2B3945]',

            'odd:bg-white',
            'even:bg-[#F5F4F6]',

            'dark:odd:bg-[#18232D]',
            'dark:even:bg-[#202D38]',

            'hover:bg-[#F0EAF5]',
            'dark:hover:bg-[#293744]',

            'text-[#684381]',
            'dark:text-[#D2C3DF]',

            'transition-colors',
            'flex',
            'w-full'
        ].join(' ')

        const totalObj = getTotalObjectOfTask(task)
        allTaskObj += totalObj

        // Col 1: Task ID
        const taskIdCell = createCell(task.taskId, 'font-semibold truncate w-[34%]')

        // Col 2: Start date
        const dateCell = createCell(formatDate(task.createdAt), 'w-[20%]')

        // Col 3: Sum frame
        const frames = createCell(`${task.frames.length}/${task.totalFrames}`, 'text-left font-medium w-[12%]')

        // Col 4: Sum obj of task
        const objectCell = createCell(formatNumber(totalObj), 'font-semibold text-center tabular-nums w-[10%]')

        // Col 4: Money
        const amountCell = createCell(calcMoney(totalObj), 'text-right font-semibold tabular-nums w-[24%]')

        const checkbox = createCheckbox(task.taskId)
        const cellCheckbox = createCell(checkbox, 'w-[4%]')

        tr.append(cellCheckbox, taskIdCell, dateCell, frames, objectCell, amountCell)

        fragment.appendChild(tr)
    })

    taskTableBody.appendChild(fragment)

    if (selectedTasks.size > 0) {
        updateTaskTotalInfo()
        return
    }
    taskTotal.textContent = `${filteredTasks.length} Task • ${formatNumber(allTaskObj)} Obj • ${calcMoney(allTaskObj)}`
}

// ==========================================
// LOAD DASHBOARD DATA
// ==========================================
async function loadDashboard() {
    try {
        console.log('[POPUP] Loading dashboard...')

        const currentTaskId = await getCurrentTaskId()

        const storageData = await chrome.storage.local.get(null)

        // Get record
        taskList = Object.entries(storageData)
            .filter(([_, value]) => {
                return (
                    value &&
                    typeof value === 'object' &&
                    typeof value.taskId === 'string' &&
                    Array.isArray(value.frames)
                )
            })
            .map(([key, value]) => ({
                ...value,
                taskId: value.taskId || key
            }))

        const currentTask = currentTaskId ? storageData[currentTaskId] : null

        renderCurrentTask(currentTaskId, currentTask)
        renderTaskTable()

        // Update refresh time
        lastUpdated.textContent = `Cập nhật: ${new Intl.DateTimeFormat('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Ho_Chi_Minh'
        }).format(new Date())}`
    } catch (error) {
        console.error('[POPUP] Load error:', error)

        currentTaskLine.textContent = 'Không thể tải dữ liệu.'
        currentTaskMeta.textContent = error.message
    }
}

// ==========================================
// AUTO REFRESH WHEN STORAGE CHANGES
// ==========================================
chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' || areaName === 'session') {
        loadDashboard()
    }
})

// ==========================================
// EVENT
// ==========================================
refreshButton.addEventListener('click', () => {
    loadDashboard()
})

taskSearch.addEventListener(
    'input',
    debounce(() => {
        const keyword = taskSearch.value.trim().toLowerCase()
        clearSearchBtn.hidden = !keyword
        renderTaskTable()
    }, 300)
)

clearSearchBtn.addEventListener('click', () => {
    clearSearchBtn.hidden = true
    taskSearch.value = ''
    taskSearch.focus()
    renderTaskTable()
})

delTaskBtn.addEventListener('click', async () => {
    if (selectedTasks.size === 0) return

    const taskIds = [...selectedTasks]

    const confirmed = confirm(`Bạn có chắc muốn xóa ${selectedTasks.size} Task đã chọn?`)
    if (!confirmed) return

    try {
        delTaskBtn.disabled = true

        // Clear from storage
        await chrome.storage.local.remove(taskIds)

        // Clear and render table
        const newTaskList = taskList.filter((task) => !selectedTasks.has(task.taskId))

        taskList = [...newTaskList]
        renderTaskTable()

        selectedTasks.clear()
    } catch (error) {
        console.error('[DELETE TASK] Error:', error)
        alert('Không thể xóa Task. Vui lòng thử lại.')
    }
})

function debounce(callback, delay = 500) {
    let timeoutId

    return (...args) => {
        clearTimeout(timeoutId)
        timeoutId = setTimeout(() => callback(...args), delay)
    }
}

// =========================================
// THEME
// =========================================
function setTheme(theme) {
    const isDark = theme === 'dark'

    // Update UI
    document.documentElement.classList.toggle('dark', isDark)

    // Save choice
    localStorage.setItem('theme', theme)

    // Update tooltip
    if (themeToggle) {
        const nextTheme = isDark ? 'Light' : 'Dark'

        themeToggle.title = `Chuyển sang ${nextTheme} Mode`
        themeToggle.setAttribute('aria-label', `Chuyển sang ${nextTheme} Mode`)
    }
}

function initTheme() {
    if (!themeToggle) return

    const savedTheme = localStorage.getItem('theme')
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
    const initialTheme = savedTheme || (systemDark.matches ? 'dark' : 'light')

    setTheme(initialTheme)

    themeToggle.addEventListener('click', () => {
        const isDark = document.documentElement.classList.contains('dark')
        setTheme(isDark ? 'light' : 'dark')
    })
}

// ==========================================
// INITIALIZE
// ==========================================
loadDashboard()
initTheme()
