const state = {
  token: localStorage.getItem("token") || "",
  currentUser: JSON.parse(localStorage.getItem("currentUser") || "null"),
  records: [],
  users: [],
  logs: [],
  selectedRecordId: null,
  showAllColumns: true,
  visibleColumnKeys: [],
  searchColumn: "any",
  searchText: ""
};

const COLUMN_NAMES = {
  coluna01: "Nucleo",
  coluna02: "Polo",
  coluna03: "Setor",
  coluna04: "DV",
  coluna05: "RG",
  coluna06: "Nome Completo",
  coluna07: "Data de Nascimento",
  coluna08: "Sexo",
  coluna09: "Estado Civil",
  coluna10: "Cargo",
  coluna11: "Departamento",
  coluna12: "Tipo de Vínculo",
  coluna13: "Salário",
  coluna14: "Data de Admissão",
  coluna15: "Carga Horária",
  coluna16: "Email Corporativo",
  coluna17: "Telefone",
  coluna18: "Endereço",
  coluna19: "Cidade",
coluna20: "Observações"
};

const RECORD_TABLE_COLUMNS = Array.from({ length: 16 }, (_, idx) => {
  return `coluna${String(idx + 5).padStart(2, "0")}`;
});
const VISUAL_COLUMNS = [
  { key: "codigoMascara", label: "Codigo Integrado (C01-C04)" },
  ...RECORD_TABLE_COLUMNS.map((columnKey) => {
    const colNumber = columnKey.slice(-2);
    return { key: columnKey, label: `${COLUMN_NAMES[columnKey]} (C${colNumber})` };
  })
];

const loginScreen = document.getElementById("login-screen");
const appScreen = document.getElementById("app-screen");
const loginForm = document.getElementById("login-form");
const logoutBtn = document.getElementById("logout-btn");
const currentUserLabel = document.getElementById("current-user");
const toastEl = document.getElementById("toast");

const tabs = Array.from(document.querySelectorAll(".tab"));
const panels = Array.from(document.querySelectorAll(".tab-panel"));

const recordsHeaderRow = document.getElementById("records-header-row");
const recordsTbody = document.getElementById("records-tbody");
const recordsTable = document.getElementById("records-table");
const recordsTableScroll = document.getElementById("records-table-scroll");
const recordsTopScroll = document.getElementById("records-top-scroll");
const recordsTopSpacer = document.getElementById("records-top-spacer");

const recordModal = document.getElementById("record-modal");
const closeRecordModalBtn = document.getElementById("close-record-modal-btn");
const recordForm = document.getElementById("record-form");
const recordFormTitle = document.getElementById("record-form-title");
const recordIdInput = document.getElementById("record-id");
const codigoMascaraInput = document.getElementById("codigo-mascara");
const coluna05Input = document.getElementById("coluna05");
const extraFieldsContainer = document.getElementById("extra-fields");
const newRecordBtn = document.getElementById("new-record-btn");
const deleteRecordBtn = document.getElementById("delete-record-btn");
const clearRecordBtn = document.getElementById("clear-record-btn");
const searchColumnSelect = document.getElementById("search-column");
const searchTextInput = document.getElementById("search-text");
const clearSearchBtn = document.getElementById("clear-search-btn");
const columnCombobox = document.getElementById("column-combobox");
const columnSelectorBtn = document.getElementById("column-selector-btn");
const columnSelectorPanel = document.getElementById("column-selector-panel");
const columnSelectorAll = document.getElementById("column-selector-all");
const columnSelectorOptions = document.getElementById("column-selector-options");
const importJsonInput = document.getElementById("import-json-input");
const exportXlsmBtn = document.getElementById("export-xlsm-btn");

const userForm = document.getElementById("user-form");
const userFormTitle = document.getElementById("user-form-title");
const userIdInput = document.getElementById("user-id");
const userUsernameInput = document.getElementById("user-username");
const userNameInput = document.getElementById("user-name");
const userRoleInput = document.getElementById("user-role");
const userPasswordInput = document.getElementById("user-password");
const clearUserBtn = document.getElementById("clear-user-btn");
const usersTbody = document.getElementById("users-tbody");

const logsTbody = document.getElementById("logs-tbody");
const refreshLogsBtn = document.getElementById("refresh-logs-btn");

const extraFieldInputs = {};
let columnOptionInputs = [];
let syncingTopScroll = false;
let syncingBottomScroll = false;

function showToast(message, isError = false) {
  toastEl.textContent = message;
  toastEl.style.background = isError ? "var(--danger)" : "var(--primary)";
  toastEl.classList.remove("hidden");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 2800);
}

function formatDateTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("pt-BR");
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function formatMask(value) {
  const digits = String(value || "").replace(/\D/g, "").slice(0, 11);
  const parts = [];
  if (digits.length > 0) parts.push(digits.slice(0, 3));
  if (digits.length > 3) parts.push(digits.slice(3, 6));
  if (digits.length > 6) parts.push(digits.slice(6, 9));
  if (digits.length > 9) parts.push(digits.slice(9, 11));

  if (parts.length <= 3) {
    return parts.join(".");
  }

  return `${parts.slice(0, 3).join(".")}-${parts[3]}`;
}

function requireMaskedCode(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length !== 11) {
    throw new Error("Informe o codigo no formato 000.000.000-00.");
  }
  return formatMask(digits);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, {
    method: options.method || "GET",
    headers,
    body: options.body
      ? options.body instanceof FormData
        ? options.body
        : JSON.stringify(options.body)
      : undefined
  });

  if (response.status === 401) {
    doLogout(false);
    throw new Error("Sessao expirada. Faca login novamente.");
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    throw new Error(payload?.error || "Falha ao processar requisicao.");
  }

  return payload;
}

function openRecordModal() {
  recordModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeRecordModal() {
  recordModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
}

function setRecordTitle(recordId) {
  recordFormTitle.textContent = recordId
    ? `Editando Linha ${recordId}`
    : "Nova Linha";
}

function mountExtraFields() {
  for (let i = 6; i <= 20; i += 1) {
    const key = `coluna${String(i).padStart(2, "0")}`;
    const wrapper = document.createElement("div");
    const label = document.createElement("label");
    const input = document.createElement("input");

    label.setAttribute("for", key);
    label.textContent = `${COLUMN_NAMES[key]} (C${String(i).padStart(2, "0")})`;
    input.id = key;
    input.placeholder = `Digite ${COLUMN_NAMES[key].toLowerCase()}`;

    wrapper.appendChild(label);
    wrapper.appendChild(input);
    extraFieldsContainer.appendChild(wrapper);
    extraFieldInputs[key] = input;
  }
}

function mountRecordHeader() {
  recordsHeaderRow.innerHTML = "";
}

function getVisibleColumns() {
  if (state.showAllColumns) {
    return VISUAL_COLUMNS;
  }

  const selected = new Set(state.visibleColumnKeys);
  const visible = VISUAL_COLUMNS.filter((column) => selected.has(column.key));
  return visible.length ? visible : VISUAL_COLUMNS;
}

function renderRecordHeader(visibleColumns) {
  recordsHeaderRow.innerHTML = "";

  const thId = document.createElement("th");
  thId.textContent = "ID";
  recordsHeaderRow.appendChild(thId);

  visibleColumns.forEach((column) => {
    const th = document.createElement("th");
    th.textContent = column.label;
    recordsHeaderRow.appendChild(th);
  });
}

function mountSearchOptions() {
  searchColumnSelect.innerHTML = "";

  const options = [{ value: "any", label: "Qualquer Uma" }];
  options.push({ value: "codigoMascara", label: "Codigo Integrado (C01-C04)" });
  for (let i = 1; i <= 20; i += 1) {
    const key = `coluna${String(i).padStart(2, "0")}`;
    options.push({
      value: key,
      label: `${COLUMN_NAMES[key]} (C${String(i).padStart(2, "0")})`
    });
  }

  options.forEach((optionData) => {
    const option = document.createElement("option");
    option.value = optionData.value;
    option.textContent = optionData.label;
    searchColumnSelect.appendChild(option);
  });

  searchColumnSelect.value = state.searchColumn;
}

function getCheckedColumnKeys() {
  return columnOptionInputs.filter((input) => input.checked).map((input) => input.dataset.key);
}

function updateColumnSelectorLabel() {
  if (state.showAllColumns) {
    columnSelectorBtn.textContent = "Colunas: Todas";
    return;
  }

  const count = state.visibleColumnKeys.length;
  if (count <= 1) {
    const selectedColumn = VISUAL_COLUMNS.find((column) => column.key === state.visibleColumnKeys[0]);
    columnSelectorBtn.textContent = selectedColumn
      ? `Coluna: ${selectedColumn.label}`
      : "Colunas";
    return;
  }

  columnSelectorBtn.textContent = `Colunas: ${count} selecionadas`;
}

function applyColumnSelectionFromInputs() {
  const selectedKeys = getCheckedColumnKeys();

  if (selectedKeys.length === 0) {
    columnSelectorAll.checked = true;
    state.showAllColumns = true;
    state.visibleColumnKeys = [];
  } else {
    columnSelectorAll.checked = false;
    state.showAllColumns = false;
    state.visibleColumnKeys = selectedKeys;
  }

  updateColumnSelectorLabel();
  renderRecords();
}

function handleAllColumnsChange() {
  if (columnSelectorAll.checked) {
    columnOptionInputs.forEach((input) => {
      input.checked = false;
    });
    state.showAllColumns = true;
    state.visibleColumnKeys = [];
  } else if (getCheckedColumnKeys().length === 0) {
    columnSelectorAll.checked = true;
    state.showAllColumns = true;
    state.visibleColumnKeys = [];
  } else {
    state.showAllColumns = false;
    state.visibleColumnKeys = getCheckedColumnKeys();
  }

  updateColumnSelectorLabel();
  renderRecords();
}

function mountColumnOptions() {
  columnSelectorOptions.innerHTML = "";
  columnOptionInputs = [];

  VISUAL_COLUMNS.forEach((column) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const span = document.createElement("span");

    label.className = "column-option";
    input.type = "checkbox";
    input.dataset.key = column.key;
    input.checked = false;
    span.textContent = column.label;

    input.addEventListener("change", () => {
      if (input.checked) {
        columnSelectorAll.checked = false;
      }
      applyColumnSelectionFromInputs();
    });

    label.appendChild(input);
    label.appendChild(span);
    columnSelectorOptions.appendChild(label);
    columnOptionInputs.push(input);
  });

  columnSelectorAll.checked = true;
  updateColumnSelectorLabel();
}

function syncRecordsTopScrollWidth() {
  const tableWidth = recordsTable.scrollWidth;
  const containerWidth = recordsTableScroll.clientWidth;
  recordsTopSpacer.style.width = `${tableWidth}px`;

  const hasHorizontalOverflow = tableWidth > containerWidth + 1;
  recordsTopScroll.classList.toggle("hidden", !hasHorizontalOverflow);
  recordsTopScroll.scrollLeft = recordsTableScroll.scrollLeft;
}

function setupRecordsHorizontalScroll() {
  recordsTopScroll.addEventListener("scroll", () => {
    if (syncingBottomScroll) return;
    syncingTopScroll = true;
    recordsTableScroll.scrollLeft = recordsTopScroll.scrollLeft;
    syncingTopScroll = false;
  });

  recordsTableScroll.addEventListener("scroll", () => {
    if (syncingTopScroll) return;
    syncingBottomScroll = true;
    recordsTopScroll.scrollLeft = recordsTableScroll.scrollLeft;
    syncingBottomScroll = false;
  });

  window.addEventListener("resize", () => {
    window.requestAnimationFrame(syncRecordsTopScrollWidth);
  });
}

function getFilteredRecords() {
  const term = normalizeText(state.searchText.trim());
  if (!term) return state.records;

  return state.records.filter((record) => {
    if (state.searchColumn === "any") {
      const aggregate = [
        record.id,
        record.codigoMascara,
        ...Array.from({ length: 20 }, (_v, idx) => {
          return record[`coluna${String(idx + 1).padStart(2, "0")}`] || "";
        })
      ]
        .join(" ")
        .trim();
      return normalizeText(aggregate).includes(term);
    }

    const targetValue =
      state.searchColumn === "codigoMascara"
        ? record.codigoMascara
        : record[state.searchColumn] || "";
    return normalizeText(targetValue).includes(term);
  });
}

function renderRecords() {
  recordsTbody.innerHTML = "";
  const visibleColumns = getVisibleColumns();
  renderRecordHeader(visibleColumns);
  const filteredRecords = getFilteredRecords();

  filteredRecords.forEach((record) => {
    const tr = document.createElement("tr");
    tr.dataset.id = String(record.id);

    if (Number(record.id) === Number(state.selectedRecordId)) {
      tr.classList.add("selected");
    }

    const values = [record.id];
    visibleColumns.forEach((column) => {
      const value =
        column.key === "codigoMascara"
          ? record.codigoMascara
          : record[column.key] || "";
      values.push(value);
    });

    values.forEach((value) => {
      const td = document.createElement("td");
      td.textContent = String(value);
      tr.appendChild(td);
    });

    tr.addEventListener("click", () => {
      state.selectedRecordId = record.id;
      renderRecords();
    });

    tr.addEventListener("dblclick", () => {
      selectRecord(record.id);
      openRecordModal();
    });

    recordsTbody.appendChild(tr);
  });

  if (!filteredRecords.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = visibleColumns.length + 1;
    td.textContent = "Nenhum resultado para o filtro informado.";
    tr.appendChild(td);
    recordsTbody.appendChild(tr);
  }

  window.requestAnimationFrame(syncRecordsTopScrollWidth);
}

function getRecordFormPayload() {
  const payload = {
    codigoMascara: requireMaskedCode(codigoMascaraInput.value.trim()),
    coluna05: coluna05Input.value
  };

  for (let i = 6; i <= 20; i += 1) {
    const key = `coluna${String(i).padStart(2, "0")}`;
    payload[key] = extraFieldInputs[key].value.trim();
  }

  return payload;
}

function clearRecordForm(resetSelection = true) {
  if (resetSelection) {
    state.selectedRecordId = null;
  }

  recordIdInput.value = "";
  setRecordTitle(null);
  codigoMascaraInput.value = "";
  coluna05Input.value = "Valor A";

  for (let i = 6; i <= 20; i += 1) {
    const key = `coluna${String(i).padStart(2, "0")}`;
    extraFieldInputs[key].value = "";
  }

  deleteRecordBtn.disabled = true;
  renderRecords();
}

function selectRecord(recordId) {
  const record = state.records.find((item) => Number(item.id) === Number(recordId));
  if (!record) return;

  state.selectedRecordId = record.id;
  recordIdInput.value = String(record.id);
  setRecordTitle(record.id);
  codigoMascaraInput.value = record.codigoMascara || "";
  coluna05Input.value = record.coluna05 || "Valor A";

  for (let i = 6; i <= 20; i += 1) {
    const key = `coluna${String(i).padStart(2, "0")}`;
    extraFieldInputs[key].value = record[key] || "";
  }

  deleteRecordBtn.disabled = false;
  renderRecords();
}

async function loadRecords() {
  state.records = await api("/api/records");
  renderRecords();
}

async function saveRecord(event) {
  event.preventDefault();

  try {
    const payload = getRecordFormPayload();
    const editingId = Number(recordIdInput.value);

    if (editingId) {
      await api(`/api/records/${editingId}`, { method: "PUT", body: payload });
      showToast("Linha atualizada com sucesso.");
    } else {
      await api("/api/records", { method: "POST", body: payload });
      showToast("Linha criada com sucesso.");
    }

    await Promise.all([loadRecords(), loadLogs()]);
    clearRecordForm();
    closeRecordModal();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function removeRecord() {
  const id = Number(recordIdInput.value);
  if (!id) return;

  if (!window.confirm("Confirma excluir esta linha?")) return;

  try {
    await api(`/api/records/${id}`, { method: "DELETE" });
    showToast("Linha removida.");
    await Promise.all([loadRecords(), loadLogs()]);
    clearRecordForm();
    closeRecordModal();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function importJsonFile(file) {
  if (!file) return;
  const formData = new FormData();
  formData.append("file", file);

  try {
    const result = await api("/api/records/import", {
      method: "POST",
      body: formData
    });
    showToast(`Importacao concluida: ${result.created} criados e ${result.updated} atualizados.`);
    await Promise.all([loadRecords(), loadLogs()]);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    importJsonInput.value = "";
  }
}

async function exportXlsm() {
  try {
    const response = await fetch("/api/records/export/xlsm", {
      headers: { Authorization: `Bearer ${state.token}` }
    });

    if (!response.ok) {
      let message = "Falha ao exportar XLSM.";
      try {
        const payload = await response.json();
        message = payload.error || message;
      } catch (_error) {
        // Ignorado
      }
      throw new Error(message);
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "planilha.xlsm";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    showToast("Arquivo XLSM exportado.");
    await loadLogs();
  } catch (error) {
    showToast(error.message, true);
  }
}

function renderUsers() {
  usersTbody.innerHTML = "";

  state.users.forEach((user) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${user.id}</td>
      <td>${user.username}</td>
      <td>${user.name || ""}</td>
      <td>${user.role || ""}</td>
      <td>${formatDateTime(user.createdAt)}</td>
      <td>
        <div class="actions-inline">
          <button class="btn" data-action="edit" data-id="${user.id}">Editar</button>
          <button class="btn btn-danger" data-action="delete" data-id="${user.id}">Excluir</button>
        </div>
      </td>
    `;
    usersTbody.appendChild(tr);
  });
}

function clearUserForm() {
  userIdInput.value = "";
  userFormTitle.textContent = "Novo Cadastro";
  userUsernameInput.value = "";
  userNameInput.value = "";
  userRoleInput.value = "usuario";
  userPasswordInput.value = "";
}

function editUser(userId) {
  const user = state.users.find((item) => Number(item.id) === Number(userId));
  if (!user) return;

  userIdInput.value = String(user.id);
  userFormTitle.textContent = `Editando Cadastro ${user.username}`;
  userUsernameInput.value = user.username;
  userNameInput.value = user.name || "";
  userRoleInput.value = user.role || "usuario";
  userPasswordInput.value = "";
}

async function deleteUser(userId) {
  if (!window.confirm("Confirma excluir este cadastro de usuario?")) return;

  try {
    await api(`/api/users/${userId}`, { method: "DELETE" });
    showToast("Cadastro removido.");
    await Promise.all([loadUsers(), loadLogs()]);
    clearUserForm();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function saveUser(event) {
  event.preventDefault();

  const payload = {
    username: userUsernameInput.value.trim(),
    name: userNameInput.value.trim(),
    role: userRoleInput.value
  };
  const userId = Number(userIdInput.value);

  if (userPasswordInput.value.trim()) {
    payload.password = userPasswordInput.value;
  } else if (!userId) {
    showToast("Senha e obrigatoria para novo cadastro.", true);
    return;
  }

  try {
    if (userId) {
      await api(`/api/users/${userId}`, { method: "PUT", body: payload });
      showToast("Cadastro atualizado.");
    } else {
      await api("/api/users", { method: "POST", body: payload });
      showToast("Cadastro criado.");
    }

    await Promise.all([loadUsers(), loadLogs()]);
    clearUserForm();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function loadUsers() {
  state.users = await api("/api/users");
  renderUsers();
}

function renderLogs() {
  logsTbody.innerHTML = "";
  state.logs.forEach((log) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${formatDateTime(log.createdAt)}</td>
      <td>${log.user || ""}</td>
      <td>${log.action || ""}</td>
      <td>${log.entity || ""}</td>
      <td>${log.message || ""}</td>
    `;
    logsTbody.appendChild(tr);
  });
}

async function loadLogs() {
  state.logs = await api("/api/logs");
  renderLogs();
}

function activateTab(tabId) {
  tabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === tabId);
  });
  panels.forEach((panel) => {
    panel.classList.toggle("active", panel.id === tabId);
  });

  if (tabId === "tab-planilha") {
    window.requestAnimationFrame(syncRecordsTopScrollWidth);
  }
}

async function doLogin(event) {
  event.preventDefault();

  const formData = new FormData(loginForm);
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");

  try {
    const response = await api("/api/auth/login", {
      method: "POST",
      body: { username, password }
    });

    state.token = response.token;
    state.currentUser = response.user;
    localStorage.setItem("token", state.token);
    localStorage.setItem("currentUser", JSON.stringify(state.currentUser));
    loginForm.reset();
    await showApp();
    showToast("Login realizado.");
  } catch (error) {
    showToast(error.message, true);
  }
}

function showLogin() {
  loginScreen.classList.remove("hidden");
  appScreen.classList.add("hidden");
}

async function showApp() {
  loginScreen.classList.add("hidden");
  appScreen.classList.remove("hidden");
  currentUserLabel.textContent = `Usuario: ${state.currentUser?.username || "-"}`;
  activateTab("tab-planilha");

  await Promise.all([loadRecords(), loadUsers(), loadLogs()]);
}

function doLogout(callApi = true) {
  if (callApi && state.token) {
    api("/api/auth/logout", { method: "POST" }).catch(() => {});
  }

  state.token = "";
  state.currentUser = null;
  localStorage.removeItem("token");
  localStorage.removeItem("currentUser");
  showLogin();
}

function openCreateModal() {
  clearRecordForm();
  openRecordModal();
}

async function bootstrap() {
  mountExtraFields();
  mountRecordHeader();
  mountSearchOptions();
  mountColumnOptions();
  setupRecordsHorizontalScroll();

  codigoMascaraInput.addEventListener("input", () => {
    codigoMascaraInput.value = formatMask(codigoMascaraInput.value);
  });

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => activateTab(tab.dataset.tab));
  });

  loginForm.addEventListener("submit", doLogin);
  logoutBtn.addEventListener("click", () => doLogout(true));

  newRecordBtn.addEventListener("click", openCreateModal);
  recordForm.addEventListener("submit", saveRecord);
  clearRecordBtn.addEventListener("click", () => clearRecordForm(false));
  deleteRecordBtn.addEventListener("click", removeRecord);
  closeRecordModalBtn.addEventListener("click", closeRecordModal);
  searchColumnSelect.addEventListener("change", () => {
    state.searchColumn = searchColumnSelect.value;
    renderRecords();
  });
  searchTextInput.addEventListener("input", () => {
    state.searchText = searchTextInput.value;
    renderRecords();
  });
  clearSearchBtn.addEventListener("click", () => {
    state.searchColumn = "any";
    state.searchText = "";
    searchColumnSelect.value = "any";
    searchTextInput.value = "";
    renderRecords();
  });
  columnSelectorBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    columnSelectorPanel.classList.toggle("hidden");
  });
  columnSelectorAll.addEventListener("change", handleAllColumnsChange);
  columnSelectorPanel.addEventListener("click", (event) => {
    event.stopPropagation();
  });
  document.addEventListener("click", (event) => {
    if (!columnCombobox.contains(event.target)) {
      columnSelectorPanel.classList.add("hidden");
    }
  });

  recordModal.addEventListener("click", (event) => {
    if (event.target === recordModal) {
      closeRecordModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !recordModal.classList.contains("hidden")) {
      closeRecordModal();
    }
  });

  importJsonInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    importJsonFile(file);
  });

  exportXlsmBtn.addEventListener("click", exportXlsm);

  userForm.addEventListener("submit", saveUser);
  clearUserBtn.addEventListener("click", clearUserForm);
  usersTbody.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    const action = target.dataset.action;
    const userId = Number(target.dataset.id);
    if (!action || !userId) return;

    if (action === "edit") editUser(userId);
    if (action === "delete") deleteUser(userId);
  });

  refreshLogsBtn.addEventListener("click", async () => {
    try {
      await loadLogs();
      showToast("Logs atualizados.");
    } catch (error) {
      showToast(error.message, true);
    }
  });

  clearRecordForm();
  clearUserForm();

  if (state.token && state.currentUser) {
    try {
      await showApp();
      return;
    } catch (_error) {
      doLogout(false);
    }
  }

  showLogin();
}

bootstrap();
