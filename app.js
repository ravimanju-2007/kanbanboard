// 1. Data Models and LocalStorage Engine
const DEFAULT_BOARD = {
  columns: [
    { id: 'backlog',    title: 'Backlog',      cards: [] },
    { id: 'todo',       title: 'To Do',        cards: [] },
    { id: 'inprogress', title: 'In Progress',  cards: [] },
    { id: 'done',       title: 'Done',         cards: [] },
  ]
};

let board = loadBoard();
let searchQuery = '';
let currentFilterPriority = 'all';

// Global references for drag tracking
let draggedCardId = null;
let draggedFromCol = null;

function loadBoard() {
  const raw = localStorage.getItem('kanban-board');
  return raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(DEFAULT_BOARD));
}

function saveBoard() {
  localStorage.setItem('kanban-board', JSON.stringify(board));
}

// 2. Core Rendering Pipeline
function renderBoard() {
  const container = document.getElementById('board-container');
  container.innerHTML = '';

  board.columns.forEach(column => {
    const columnEl = document.createElement('div');
    columnEl.className = 'column';
    columnEl.setAttribute('data-id', column.id);

    // Filter counts based on active global search modifiers
    const activeCards = column.cards.filter(card => matchFilter(card));

    columnEl.innerHTML = `
      <div class="column-header">
        <span>${column.title}</span>
        <span class="card-count">${column.cards.length}</span>
      </div>
      <div class="card-list" data-col-id="${column.id}"></div>
      <button class="add-btn" onclick="showAddForm('${column.id}')">+ Add Card</button>
      <div class="form-container" id="form-${column.id}"></div>
    `;

    const cardListEl = columnEl.querySelector('.card-list');
    
    column.cards.forEach(card => {
      const cardEl = createCardElement(card, column.id);
      cardListEl.appendChild(cardEl);
    });

    // Native Drag and Drop column listeners
    cardListEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      const afterElement = getCardAfterCursor(cardListEl, e.clientY);
      const draggingCard = document.querySelector('.dragging');
      if (afterElement == null) {
        cardListEl.appendChild(draggingCard);
      } else {
        cardListEl.insertBefore(draggingCard, afterElement);
      }
    });

    cardListEl.addEventListener('drop', (e) => {
      e.preventDefault();
      const afterElement = getCardAfterCursor(cardListEl, e.clientY);
      const afterCardId = afterElement ? afterElement.getAttribute('data-id') : null;
      executeDrop(column.id, afterCardId);
    });

    container.appendChild(columnEl);
  });
}

// 3. Card Element Factory & Inline Editors
function createCardElement(card, colId) {
  const cardEl = document.createElement('div');
  cardEl.className = `card ${card.priority.toLowerCase()}`;
  cardEl.setAttribute('data-id', card.id);
  cardEl.setAttribute('draggable', 'true');
  cardEl.setAttribute('tabindex', '0');

  // Evaluate structural filters immediately
  if (!matchFilter(card)) {
    cardEl.classList.add('filtered-out');
  }

  cardEl.innerHTML = `
    <div class="card-title" contenteditable="false" data-field="title">${card.title}</div>
    <div class="card-desc" contenteditable="false" data-field="description">${card.description || 'Add description...'}</div>
    <div class="card-meta">
      <select class="priority-select">
        <option value="P1" ${card.priority === 'P1' ? 'selected' : ''}>P1</option>
        <option value="P2" ${card.priority === 'P2' ? 'selected' : ''}>P2</option>
        <option value="P3" ${card.priority === 'P3' ? 'selected' : ''}>P3</option>
        <option value="P4" ${card.priority === 'P4' ? 'selected' : ''}>P4</option>
      </select>
      <span>${new Date(card.timestamp).toLocaleDateString()}</span>
    </div>
  `;

  // HTML Drag & Drop Logic
  cardEl.addEventListener('dragstart', (e) => {
    draggedCardId = card.id;
    draggedFromCol = colId;
    e.dataTransfer.setData('text/plain', card.id);
    cardEl.classList.add('dragging');
  });

  cardEl.addEventListener('dragend', () => {
    cardEl.classList.remove('dragging');
  });

  // Inline Editable Logic (Esc / Enter overrides)
  ['title', 'description'].forEach(field => {
    const fieldEl = cardEl.querySelector(`[data-field="${field}"]`);
    
    fieldEl.addEventListener('dblclick', () => {
      fieldEl.contentEditable = "true";
      fieldEl.focus();
      // Store initial state for escape recovery fallback
      fieldEl.setAttribute('data-original', fieldEl.innerText);
    });

    fieldEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        if(field === 'title') e.preventDefault(); // Break lines inside descriptions only
        fieldEl.blur();
      }
      if (e.key === 'Escape') {
        fieldEl.innerText = fieldEl.getAttribute('data-original');
        fieldEl.contentEditable = "false";
        fieldEl.blur();
      }
    });

    fieldEl.addEventListener('blur', () => {
      fieldEl.contentEditable = "false";
      updateCardData(card.id, field, fieldEl.innerText);
    });
  });

  // Priority Dropdown Event Change Handling
  cardEl.querySelector('.priority-select').addEventListener('change', (e) => {
    updateCardData(card.id, 'priority', e.target.value);
  });

  // Keyboard Interaction Accessibility Trigger
  cardEl.addEventListener('keydown', (e) => {
    if (e.key === ' ') {
      e.preventDefault();
      openAccessibilityMenu(cardEl, card.id, colId);
    }
  });

  return cardEl;
}

// 4. Dynamic Creation and Placement Calculations
function showAddForm(colId) {
  const formContainer = document.getElementById(`form-${colId}`);
  formContainer.innerHTML = `
    <div class="inline-form">
      <textarea id="text-${colId}" placeholder="Enter card title..." rows="2"></textarea>
      <div class="form-actions">
        <button class="confirm-btn" onclick="addCard('${colId}')">Add</button>
        <button class="cancel-btn" onclick="closeForm('${colId}')">Cancel</button>
      </div>
    </div>
  `;
  document.getElementById(`text-${colId}`).focus();
}

function closeForm(colId) {
  document.getElementById(`form-${colId}`).innerHTML = '';
}

function addCard(colId) {
  const textInput = document.getElementById(`text-${colId}`).value.trim();
  if (!textInput) return;

  const newCard = {
    id: crypto.randomUUID(),
    title: textInput,
    description: '',
    priority: 'P4',
    timestamp: Date.now()
  };

  const col = board.columns.find(c => c.id === colId);
  col.cards.push(newCard);
  
  saveBoard();
  renderBoard();
}

function updateCardData(cardId, field, value) {
  board.columns.forEach(col => {
    const card = col.cards.find(c => c.id === cardId);
    if (card) {
      card[field] = value;
    }
  });
  saveBoard();
  // Safe UI update to keep cursor focus consistent during edits
  if(field === 'priority') renderBoard();
}

// 5. Drag-and-Drop Positional Calculator
function getCardAfterCursor(columnListElement, y) {
  const cards = [...columnListElement.querySelectorAll('.card:not(.dragging)')];
  return cards.reduce((closest, card) => {
    const box = card.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      return { offset: offset, element: card };
    } else {
      return closest;
    }
  }, { offset: -Infinity }).element;
}

function executeDrop(targetColId, afterCardId) {
  if (!draggedCardId) return;

  let targetCard = null;
  
  // Pluck item from native source state tracking references
  board.columns.forEach(col => {
    const index = col.cards.findIndex(c => c.id === draggedCardId);
    if (index !== -1) {
      targetCard = col.cards.splice(index, 1)[0];
    }
  });

  if (!targetCard) return;

  const targetCol = board.columns.find(c => c.id === targetColId);
  
  if (afterCardId === null) {
    targetCol.cards.push(targetCard);
  } else {
    const insertIndex = targetCol.cards.findIndex(c => c.id === afterCardId);
    targetCol.cards.splice(insertIndex, 0, targetCard);
  }

  draggedCardId = null;
  draggedFromCol = null;
  saveBoard();
  renderBoard();
}

// 6. Search and Filter Engine Logic
function matchFilter(card) {
  const matchesSearch = card.title.toLowerCase().includes(searchQuery) || 
                        card.description.toLowerCase().includes(searchQuery);
  const matchesPriority = currentFilterPriority === 'all' || card.priority === currentFilterPriority;
  return matchesSearch && matchesPriority;
}

document.getElementById('search-input').addEventListener('input', (e) => {
  searchQuery = e.target.value.toLowerCase();
  renderBoard();
});

document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilterPriority = btn.getAttribute('data-priority');
    renderBoard();
  });
});

// 7. Keyboard Accessibility Features (WAI-ARIA Pattern fallback)
function openAccessibilityMenu(element, cardId, colId) {
  // Clear pre-existing menus
  const existingMenu = document.querySelector('.context-menu');
  if(existingMenu) existingMenu.remove();

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  
  const currentColIndex = board.columns.findIndex(c => c.id === colId);
  const nextCol = board.columns[currentColIndex + 1];

  let menuHTML = '';
  if (nextCol) {
    menuHTML += `<button id="menu-move">Move to: ${nextCol.title}</button>`;
  }
  menuHTML += `<button id="menu-delete" style="color:red;">Delete Card</button>`;
  menuHTML += `<button id="menu-cancel">Cancel</button>`;
  
  menu.innerHTML = menuHTML;
  element.appendChild(menu);

  // Set keyboard focus directly onto first option
  const firstBtn = menu.querySelector('button');
  firstBtn.focus();

  menu.querySelector('#menu-cancel').addEventListener('click', () => menu.remove());
  
  if(nextCol) {
    menu.querySelector('#menu-move').addEventListener('click', () => {
      draggedCardId = cardId;
      executeDrop(nextCol.id, null);
      menu.remove();
    });
  }

  menu.querySelector('#menu-delete').addEventListener('click', () => {
    const col = board.columns.find(c => c.id === colId);
    col.cards = col.cards.filter(c => c.id !== cardId);
    saveBoard();
    renderBoard();
    menu.remove();
  });
}

// Global initialization entrypoint
renderBoard();
