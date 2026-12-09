const API_URL = 'https://dummyjson.com/todos';
const STORAGE_KEY = 'taskAppTasks';
const DAYS_KEY = 'taskAppGeneratedDays';

// В API dummyjson 150 задач. Каждый день берём следующие 6 (набор зависит от даты)
const TASKS_PER_DAY = 6;
const API_TOTAL = 150;

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch (error) {
    console.error('Не удалось сохранить задачи:', error);
  }
}

function loadSavedTasks() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return null;
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : null;
  } catch (error) {
    console.error('Не удалось прочитать сохранённые задачи:', error);
    return null;
  }
}

// Дни, для которых задачи из API уже загружены
function saveGeneratedDays() {
  try {
    localStorage.setItem(DAYS_KEY, JSON.stringify(generatedDays));
  } catch (error) {
    console.error('Не удалось сохранить список дней:', error);
  }
}

function loadGeneratedDays() {
  try {
    const saved = localStorage.getItem(DAYS_KEY);
    if (saved === null) return null;
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : null;
  } catch (error) {
    console.error('Не удалось прочитать список дней:', error);
    return null;
  }
}

const WEEK_LABELS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

const DEFAULT_TIMES = [
  '8:00 AM',
  '12:00 PM',
  '2:00 PM',
  '5:00 PM',
  '6:00 PM',
  '8:00 PM'
];

// Настоящая сегодняшняя дата (раньше была зашита 8 декабря 2026)
const today = new Date();
today.setHours(0, 0, 0, 0);

let selectedDate = new Date(today);
let calendarViewDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
let isCalendarOpen = false;

let searchQuery = '';
let tasks = [];
let generatedDays = [];
const loadingDays = new Set(); // дни, которые грузятся прямо сейчас
const failedDays = new Set(); // дни, для которых API не ответил

const appFrame = document.getElementById('appFrame');
const weekStrip = document.getElementById('weekStrip');
const taskList = document.getElementById('taskList');
const tasksHeading = document.getElementById('tasksHeading');
const searchInput = document.getElementById('searchInput');
const themeToggle = document.getElementById('themeToggle');

const calendarSheet = document.getElementById('calendarSheet');
const calMonthTitle = document.getElementById('calMonthTitle');
const calendarGrid = document.getElementById('calendarGrid');
const prevMonthBtn = document.getElementById('prevMonthBtn');
const nextMonthBtn = document.getElementById('nextMonthBtn');

const mobileHomeBtn = document.getElementById('mobileHomeBtn');
const mobileCalendarBtn = document.getElementById('mobileCalendarBtn');
const desktopHomeBtn = document.getElementById('desktopHomeBtn');
const desktopCalendarBtn = document.getElementById('desktopCalendarBtn');

const taskModal = document.getElementById('taskModal');
const modalTitle = document.getElementById('modalTitle');
const taskForm = document.getElementById('taskForm');
const editTaskId = document.getElementById('editTaskId');
const taskTimeInput = document.getElementById('taskTimeInput');
const taskTextInput = document.getElementById('taskTextInput');
const openModalBtn = document.getElementById('openModalBtn');
const cancelModalBtn = document.getElementById('cancelModalBtn');

function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Номер дня (сколько дней прошло с 1970 года), нужен чтобы набор задач зависел от даты
function getDayIndex(date) {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

// Загрузка сохранённых задач и задач на выбранный день
async function fetchTasks() {
  const savedTasks = loadSavedTasks();
  tasks = savedTasks !== null ? savedTasks : [];

  generatedDays = loadGeneratedDays();

  // Первый запуск после обновления: дни, где уже есть задачи, считаем загруженными
  if (generatedDays === null) {
    generatedDays = [...new Set(tasks.map(t => t.dateKey))];
    saveGeneratedDays();
  }

  renderTasks();
  renderCalendar();

  await ensureDayTasks(selectedDate);
}

// Если для дня ещё нет задач из API, загружаем 6 новых
async function ensureDayTasks(date) {
  const key = toDateKey(date);

  if (generatedDays.includes(key) || loadingDays.has(key)) return;

  loadingDays.add(key);
  failedDays.delete(key);
  renderTasks();

  try {
    const dayIndex = getDayIndex(date);
    const setsCount = Math.floor(API_TOTAL / TASKS_PER_DAY); // 25 наборов
    const skip = (dayIndex % setsCount) * TASKS_PER_DAY;

    const response = await fetch(`${API_URL}?limit=${TASKS_PER_DAY}&skip=${skip}`);

    if (!response.ok) {
      throw new Error('Не удалось загрузить задачи');
    }

    const data = await response.json();

    const newTasks = data.todos.map((item, index) => ({
      id: dayIndex * 1000 + item.id, // уникальный id для каждого дня
      dateKey: key,
      time: DEFAULT_TIMES[index] || '9:00 AM',
      text: item.todo,
      completed: false,
      isLocalOnly: true
    }));

    tasks = tasks.concat(newTasks);
    generatedDays.push(key);

    saveTasks();
    saveGeneratedDays();
  } catch (error) {
    console.error('Ошибка API:', error);
    failedDays.add(key);
  } finally {
    loadingDays.delete(key);
    renderTasks();
    renderCalendar();
  }
}

// Создание задачи
async function createTaskAPI(time, text) {
  return {
    id: Date.now(),
    dateKey: toDateKey(selectedDate),
    time,
    text,
    completed: false,
    isLocalOnly: true
  };
}

// Обновление задачи
async function updateTaskAPI(task, updates) {
  if (!task.isLocalOnly) {
    const response = await fetch(`${API_URL}/${task.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        todo: updates.text ?? task.text,
        completed: updates.completed ?? task.completed
      })
    });

    if (!response.ok) {
      throw new Error('Не удалось обновить задачу');
    }
  }
}

// Удаление задачи
async function deleteTaskAPI(task) {
  if (!task.isLocalOnly) {
    const response = await fetch(`${API_URL}/${task.id}`, {
      method: 'DELETE'
    });

    if (!response.ok) {
      throw new Error('Не удалось удалить задачу');
    }
  }
}

// Неделя
function renderWeek() {
  const center = new Date(selectedDate);
  const days = [];

  for (let offset = -3; offset <= 3; offset++) {
    const d = new Date(center);
    d.setDate(center.getDate() + offset);
    days.push(d);
  }

  const selectedKey = toDateKey(selectedDate);

  weekStrip.innerHTML = days.map(d => {
    const key = toDateKey(d);
    const active = key === selectedKey;

    return `
      <button class="day-col ${active ? 'active' : ''}" data-date="${key}">
        <span class="day-circle">${d.getDate()}</span>
        <span class="day-label">${WEEK_LABELS[d.getDay()]}</span>
      </button>
    `;
  }).join('');

  weekStrip.querySelectorAll('.day-col').forEach(btn => {
    btn.addEventListener('click', () => {
      const [y, m, day] = btn.dataset.date.split('-').map(Number);

      selectedDate = new Date(y, m - 1, day);
      calendarViewDate = new Date(y, m - 1, 1);

      renderWeek();
      renderCalendar();
      renderTasks();
      ensureDayTasks(selectedDate); // задачи на этот день из API
    });
  });
}

// Календарь
function renderCalendar() {
  const year = calendarViewDate.getFullYear();
  const month = calendarViewDate.getMonth();

  calMonthTitle.textContent = `${MONTH_NAMES[month]} ${year}`;

  const firstDayOfMonth = new Date(year, month, 1);
  const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();

  const selectedKey = toDateKey(selectedDate);
  const taskDateSet = new Set(tasks.map(t => t.dateKey));

  const cells = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const dayNum = prevMonthDays - i;
    cells.push({ date: new Date(year, month - 1, dayNum), muted: true });
  }

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    cells.push({ date: new Date(year, month, dayNum), muted: false });
  }

  while (cells.length % 7 !== 0) {
    const nextDay = cells.length - (startOffset + daysInMonth) + 1;
    cells.push({ date: new Date(year, month + 1, nextDay), muted: true });
  }

  calendarGrid.innerHTML = cells.map(({ date, muted }) => {
    const key = toDateKey(date);
    const isSelected = key === selectedKey;
    const hasTasks = taskDateSet.has(key);

    return `
      <button
        type="button"
        class="cal-day-btn ${muted ? 'muted' : ''} ${isSelected ? 'selected' : ''} ${hasTasks ? 'has-tasks' : ''}"
        data-date="${key}"
      >
        ${date.getDate()}
      </button>
    `;
  }).join('');

  calendarGrid.querySelectorAll('.cal-day-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const [y, m, day] = btn.dataset.date.split('-').map(Number);

      selectedDate = new Date(y, m - 1, day);
      calendarViewDate = new Date(y, m - 1, 1);

      setCalendarOpen(false);

      renderWeek();
      renderCalendar();
      renderTasks();
      ensureDayTasks(selectedDate); // задачи на этот день из API
    });
  });
}

// Навигация
function syncNavState() {
  const activeMode = isCalendarOpen ? 'calendar' : 'home';

  [mobileHomeBtn, desktopHomeBtn].forEach(btn => {
    if (btn) {
      btn.classList.toggle('active', activeMode === 'home');
    }
  });

  [mobileCalendarBtn, desktopCalendarBtn].forEach(btn => {
    if (btn) {
      btn.classList.toggle('active', activeMode === 'calendar');
    }
  });
}

function setCalendarOpen(nextState) {
  isCalendarOpen = nextState;
  calendarSheet.classList.toggle('open', isCalendarOpen);
  syncNavState();

  if (isCalendarOpen) {
    renderCalendar();
  }
}

// Отображение задач
function renderTasks() {
  const currentKey = toDateKey(selectedDate);
  const isToday = currentKey === toDateKey(today);

  tasksHeading.textContent = isToday
    ? 'Задачи на сегодня'
    : `Задачи на ${selectedDate.getDate()} ${MONTH_NAMES[selectedDate.getMonth()].toLowerCase()}`;

  if (loadingDays.has(currentKey)) {
    taskList.innerHTML = `<p class="status-msg">Загрузка задач...</p>`;
    return;
  }

  const filtered = tasks.filter(task => {
    const matchesDay = task.dateKey === currentKey;

    const matchesSearch =
      task.text.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.time.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesDay && matchesSearch;
  });

  if (filtered.length === 0) {
    const message = failedDays.has(currentKey)
      ? 'Не удалось загрузить задачи из API. Выберите день ещё раз.'
      : 'На этот день задач нет';

    taskList.innerHTML = `<p class="status-msg">${message}</p>`;
    return;
  }

  taskList.innerHTML = filtered.map(task => `
    <div class="task-card" data-id="${task.id}">
      <div class="task-left">
        <button class="custom-checkbox ${task.completed ? 'checked' : ''}" data-action="toggle" aria-label="Отметить задачу">
          ${task.completed ? `
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          ` : ''}
        </button>

        <div class="task-info">
          <span class="task-time">${task.time}</span>
          <span class="task-text ${task.completed ? 'completed' : ''}">
            ${task.text}
          </span>
        </div>
      </div>

      <div class="task-actions">
        <button class="icon-btn" data-action="edit" aria-label="Редактировать задачу">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="3" y1="6" x2="14" y2="6"></line>
            <line x1="3" y1="11" x2="12" y2="11"></line>
            <line x1="3" y1="16" x2="9" y2="16"></line>
            <path d="M18.5 5.5a2.121 2.121 0 0 1 3 3L14 16l-4 1 1-4 7.5-7.5z"></path>
          </svg>
        </button>

        <button class="icon-btn" data-action="delete" aria-label="Удалить задачу">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
            <path d="M9 3v1H4v2h1v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6h1V4h-5V3H9zm2 5h2v9h-2V8zm4 0h2v9h-2V8zM7 8h2v9H7V8z"/>
          </svg>
        </button>
      </div>
    </div>
  `).join('');
}

// Кнопки навигации
[mobileHomeBtn, desktopHomeBtn].forEach(btn => {
  if (btn) {
    btn.addEventListener('click', () => setCalendarOpen(false));
  }
});

[mobileCalendarBtn, desktopCalendarBtn].forEach(btn => {
  if (btn) {
    btn.addEventListener('click', () => setCalendarOpen(!isCalendarOpen));
  }
});

// Переключение месяцев
prevMonthBtn.addEventListener('click', () => {
  calendarViewDate = new Date(
    calendarViewDate.getFullYear(),
    calendarViewDate.getMonth() - 1,
    1
  );
  renderCalendar();
});

nextMonthBtn.addEventListener('click', () => {
  calendarViewDate = new Date(
    calendarViewDate.getFullYear(),
    calendarViewDate.getMonth() + 1,
    1
  );
  renderCalendar();
});

// Действия с задачами
taskList.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;

  const card = btn.closest('.task-card');
  const id = Number(card.dataset.id);
  const action = btn.dataset.action;

  const targetTask = tasks.find(t => t.id === id);
  if (!targetTask) return;

  // Выполнение задачи
  if (action === 'toggle') {
    const nextCompleted = !targetTask.completed;

    tasks = tasks.map(t =>
      t.id === id ? { ...t, completed: nextCompleted } : t
    );

    saveTasks();
    renderTasks();
  }

  // Удаление задачи
  else if (action === 'delete') {
    tasks = tasks.filter(t => t.id !== id);

    saveTasks();
    renderTasks();
    renderCalendar();
  }

  // Редактирование задачи
  else if (action === 'edit') {
    modalTitle.textContent = 'Редактировать задачу';

    editTaskId.value = targetTask.id;
    taskTimeInput.value = targetTask.time;
    taskTextInput.value = targetTask.text;

    taskModal.classList.add('open');
  }
});

// Открытие окна добавления
openModalBtn.addEventListener('click', () => {
  modalTitle.textContent = 'Новая задача';

  editTaskId.value = '';
  taskTimeInput.value = '9:00 AM';
  taskTextInput.value = '';

  taskModal.classList.add('open');
  taskTextInput.focus();
});

// Закрытие окна
cancelModalBtn.addEventListener('click', () => {
  taskModal.classList.remove('open');
});

taskModal.addEventListener('click', (e) => {
  if (e.target === taskModal) {
    taskModal.classList.remove('open');
  }
});

// Сохранение и редактирование задач
taskForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const time = taskTimeInput.value.trim();
  const text = taskTextInput.value.trim();

  if (!time || !text) return;

  const saveBtn = taskForm.querySelector('.btn-save');

  saveBtn.disabled = true;
  saveBtn.textContent = 'Сохранение...';

  try {
    // Редактирование существующей задачи
    if (editTaskId.value) {
      const id = Number(editTaskId.value);
      const targetTask = tasks.find(t => t.id === id);

      if (targetTask) {
        tasks = tasks.map(t =>
          t.id === id ? { ...t, time, text } : t
        );

        saveTasks();
      }
    }

    // Добавление новой задачи
    else {
      const newTask = await createTaskAPI(time, text);

      tasks.push(newTask);

      saveTasks();
    }

    renderTasks();
    renderCalendar();

    taskModal.classList.remove('open');
  } catch (err) {
    console.error(err);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Сохранить';
  }
});

// Поиск
searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderTasks();
});

// Смена темы
themeToggle.addEventListener('click', () => {
  appFrame.classList.toggle('dark');
});

// Запуск приложения
renderWeek();
renderCalendar();
syncNavState();
fetchTasks();
