const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const XLSX = require("xlsx");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = path.join(__dirname, "data", "db.json");
const upload = multer({ storage: multer.memoryStorage() });
const sessions = new Map();
const COMBO_VALUES = ["Valor A", "Valor B", "Valor C", "Valor D"];

app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

function ensureDbFile() {
  if (!fs.existsSync(DB_FILE)) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    fs.writeFileSync(
      DB_FILE,
      JSON.stringify({ users: [], records: [], logs: [] }, null, 2),
      "utf8"
    );
  }
}

function readDb() {
  ensureDbFile();
  const raw = fs.readFileSync(DB_FILE, "utf8");
  const parsed = JSON.parse(raw || "{}");
  const db = {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    records: Array.isArray(parsed.records) ? parsed.records : [],
    logs: Array.isArray(parsed.logs) ? parsed.logs : []
  };

  if (migrateLegacyMaskedCodes(db.records)) {
    writeDb(db);
  }

  return db;
}

function normalizeMaskedDigits(value) {
  const onlyDigits = String(value || "").replace(/\D/g, "");

  if (onlyDigits.length === 10) {
    return `0${onlyDigits}`;
  }

  return onlyDigits;
}

function migrateLegacyMaskedCodes(records) {
  let changed = false;

  records.forEach((record) => {
    const normalizedDigits = normalizeMaskedDigits(
      `${record.coluna01 ?? ""}${record.coluna02 ?? ""}${record.coluna03 ?? ""}${record.coluna04 ?? ""}`
    );

    if (normalizedDigits.length !== 11) {
      return;
    }

    const coluna01 = normalizedDigits.slice(0, 3);
    const coluna02 = normalizedDigits.slice(3, 6);
    const coluna03 = normalizedDigits.slice(6, 9);
    const coluna04 = normalizedDigits.slice(9, 11);

    if (
      String(record.coluna01 ?? "") !== coluna01 ||
      String(record.coluna02 ?? "") !== coluna02 ||
      String(record.coluna03 ?? "") !== coluna03 ||
      String(record.coluna04 ?? "") !== coluna04
    ) {
      record.coluna01 = coluna01;
      record.coluna02 = coluna02;
      record.coluna03 = coluna03;
      record.coluna04 = coluna04;
      changed = true;
    }
  });

  return changed;
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

function nextId(items) {
  if (!items.length) return 1;
  return Math.max(...items.map((item) => Number(item.id) || 0)) + 1;
}

function formatMaskedCode(record) {
  const onlyDigits = normalizeMaskedDigits(
    `${record.coluna01 || ""}${record.coluna02 || ""}${record.coluna03 || ""}${record.coluna04 || ""}`
  );

  if (onlyDigits.length !== 11) {
    return "";
  }

  const p1 = onlyDigits.slice(0, 3);
  const p2 = onlyDigits.slice(3, 6);
  const p3 = onlyDigits.slice(6, 9);
  const p4 = onlyDigits.slice(9, 11);
  return `${p1}.${p2}.${p3}-${p4}`;
}

function parseMaskedCode(value) {
  const onlyDigits = normalizeMaskedDigits(value);
  if (onlyDigits.length !== 11) {
    throw new Error("Codigo invalido. Use o formato 000.000.000-00.");
  }

  return {
    coluna01: onlyDigits.slice(0, 3),
    coluna02: onlyDigits.slice(3, 6),
    coluna03: onlyDigits.slice(6, 9),
    coluna04: onlyDigits.slice(9, 11)
  };
}

function addLog(db, { action, entity, message, user }) {
  db.logs.unshift({
    id: nextId(db.logs),
    action,
    entity,
    message,
    user: user || "Sistema",
    createdAt: new Date().toISOString()
  });

  if (db.logs.length > 2000) {
    db.logs = db.logs.slice(0, 2000);
  }
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token || !sessions.has(token)) {
    return res.status(401).json({ error: "Não autorizado." });
  }

  req.auth = sessions.get(token);
  next();
}

function sanitizeRecord(record) {
  const base = {
    id: Number(record.id),
    codigoMascara: formatMaskedCode(record),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };

  for (let i = 1; i <= 20; i += 1) {
    const key = `coluna${String(i).padStart(2, "0")}`;
    base[key] = String(record[key] ?? "");
  }

  return base;
}

function normalizeRecordInput(input, currentRecord = null) {
  const payload = input || {};
  const firstFourFromMask = payload.codigoMascara
    ? parseMaskedCode(payload.codigoMascara)
    : null;

  const normalized = {};

  if (firstFourFromMask) {
    normalized.coluna01 = firstFourFromMask.coluna01;
    normalized.coluna02 = firstFourFromMask.coluna02;
    normalized.coluna03 = firstFourFromMask.coluna03;
    normalized.coluna04 = firstFourFromMask.coluna04;
  } else {
    normalized.coluna01 = String(payload.coluna01 ?? currentRecord?.coluna01 ?? "");
    normalized.coluna02 = String(payload.coluna02 ?? currentRecord?.coluna02 ?? "");
    normalized.coluna03 = String(payload.coluna03 ?? currentRecord?.coluna03 ?? "");
    normalized.coluna04 = String(payload.coluna04 ?? currentRecord?.coluna04 ?? "");

    const mergedDigits =
      `${normalized.coluna01}${normalized.coluna02}${normalized.coluna03}${normalized.coluna04}`.replace(
        /\D/g,
        ""
      );

    const normalizedDigits = normalizeMaskedDigits(mergedDigits);

    if (normalizedDigits.length !== 11) {
      throw new Error("As quatro primeiras colunas precisam formar 11 dígitos.");
    }

    normalized.coluna01 = normalizedDigits.slice(0, 3);
    normalized.coluna02 = normalizedDigits.slice(3, 6);
    normalized.coluna03 = normalizedDigits.slice(6, 9);
    normalized.coluna04 = normalizedDigits.slice(9, 11);
  }

  for (let i = 5; i <= 20; i += 1) {
    const key = `coluna${String(i).padStart(2, "0")}`;
    normalized[key] = String(payload[key] ?? currentRecord?.[key] ?? "");
  }

  if (
    normalized.coluna05 &&
    !COMBO_VALUES.includes(normalized.coluna05)
  ) {
    throw new Error(`Coluna 05 deve ser: ${COMBO_VALUES.join(", ")}`);
  }

  if (!normalized.coluna05) {
    normalized.coluna05 = COMBO_VALUES[0];
  }

  return normalized;
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  const db = readDb();
  const user = db.users.find(
    (item) =>
      item.username === String(username || "").trim() &&
      item.password === String(password || "")
  );

  if (!user) {
    return res.status(401).json({ error: "Usuário ou senha inválidos." });
  }

  const token = crypto.randomBytes(24).toString("hex");
  const authData = {
    id: user.id,
    username: user.username,
    name: user.name || user.username,
    role: user.role || "usuario"
  };
  sessions.set(token, authData);

  addLog(db, {
    action: "LOGIN",
    entity: "AUTH",
    message: `Login realizado por ${authData.username}.`,
    user: authData.username
  });
  writeDb(db);

  return res.json({ token, user: authData });
});

app.post("/api/auth/logout", authMiddleware, (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  sessions.delete(token);
  res.json({ ok: true });
});

app.get("/api/users", authMiddleware, (req, res) => {
  const db = readDb();
  const result = db.users.map((user) => ({
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt
  }));

  res.json(result);
});

app.post("/api/users", authMiddleware, (req, res) => {
  const { username, password, name, role } = req.body || {};
  const db = readDb();

  const normalizedUsername = String(username || "").trim();
  if (!normalizedUsername || !String(password || "").trim()) {
    return res
      .status(400)
      .json({ error: "Usuário e senha são obrigatórios." });
  }

  const exists = db.users.some(
    (item) => item.username.toLowerCase() === normalizedUsername.toLowerCase()
  );
  if (exists) {
    return res.status(400).json({ error: "Usuário já cadastrado." });
  }

  const newUser = {
    id: nextId(db.users),
    username: normalizedUsername,
    password: String(password),
    name: String(name || normalizedUsername),
    role: String(role || "usuario"),
    createdAt: new Date().toISOString()
  };
  db.users.push(newUser);

  addLog(db, {
    action: "CRIAR",
    entity: "USERS",
    message: `Cadastro de usuário criado: ${newUser.username}.`,
    user: req.auth.username
  });
  writeDb(db);

  res.status(201).json({
    id: newUser.id,
    username: newUser.username,
    name: newUser.name,
    role: newUser.role,
    createdAt: newUser.createdAt
  });
});

app.put("/api/users/:id", authMiddleware, (req, res) => {
  const userId = Number(req.params.id);
  const { username, password, name, role } = req.body || {};
  const db = readDb();
  const index = db.users.findIndex((item) => Number(item.id) === userId);

  if (index < 0) {
    return res.status(404).json({ error: "Usuário não encontrado." });
  }

  const current = db.users[index];
  const updatedUsername = String(username ?? current.username).trim();
  if (!updatedUsername) {
    return res.status(400).json({ error: "Usuário não pode ser vazio." });
  }

  const duplicated = db.users.some(
    (item) =>
      Number(item.id) !== userId &&
      item.username.toLowerCase() === updatedUsername.toLowerCase()
  );
  if (duplicated) {
    return res.status(400).json({ error: "Nome de usuário já em uso." });
  }

  db.users[index] = {
    ...current,
    username: updatedUsername,
    password:
      password !== undefined && String(password).trim() !== ""
        ? String(password)
        : current.password,
    name: String(name ?? current.name),
    role: String(role ?? current.role)
  };

  addLog(db, {
    action: "ATUALIZAR",
    entity: "USERS",
    message: `Cadastro de usuário atualizado: ${db.users[index].username}.`,
    user: req.auth.username
  });
  writeDb(db);

  const safe = db.users[index];
  res.json({
    id: safe.id,
    username: safe.username,
    name: safe.name,
    role: safe.role,
    createdAt: safe.createdAt
  });
});

app.delete("/api/users/:id", authMiddleware, (req, res) => {
  const userId = Number(req.params.id);
  const db = readDb();
  const index = db.users.findIndex((item) => Number(item.id) === userId);

  if (index < 0) {
    return res.status(404).json({ error: "Usuário não encontrado." });
  }

  if (Number(req.auth.id) === userId) {
    return res
      .status(400)
      .json({ error: "Não é permitido excluir o próprio usuário logado." });
  }

  const removed = db.users.splice(index, 1)[0];

  addLog(db, {
    action: "EXCLUIR",
    entity: "USERS",
    message: `Cadastro de usuário removido: ${removed.username}.`,
    user: req.auth.username
  });
  writeDb(db);

  res.json({ ok: true });
});

app.get("/api/records", authMiddleware, (_req, res) => {
  const db = readDb();
  const records = db.records
    .slice()
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map(sanitizeRecord);
  res.json(records);
});

app.post("/api/records", authMiddleware, (req, res) => {
  const db = readDb();

  let normalized;
  try {
    normalized = normalizeRecordInput(req.body, null);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const created = {
    id: nextId(db.records),
    ...normalized,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.records.push(created);

  addLog(db, {
    action: "CRIAR",
    entity: "RECORDS",
    message: `Linha ${created.id} criada na planilha.`,
    user: req.auth.username
  });
  writeDb(db);

  res.status(201).json(sanitizeRecord(created));
});

app.put("/api/records/:id", authMiddleware, (req, res) => {
  const recordId = Number(req.params.id);
  const db = readDb();
  const index = db.records.findIndex((item) => Number(item.id) === recordId);

  if (index < 0) {
    return res.status(404).json({ error: "Registro não encontrado." });
  }

  let normalized;
  try {
    normalized = normalizeRecordInput(req.body, db.records[index]);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  db.records[index] = {
    ...db.records[index],
    ...normalized,
    updatedAt: new Date().toISOString()
  };

  addLog(db, {
    action: "ATUALIZAR",
    entity: "RECORDS",
    message: `Linha ${recordId} atualizada na planilha.`,
    user: req.auth.username
  });
  writeDb(db);

  res.json(sanitizeRecord(db.records[index]));
});

app.delete("/api/records/:id", authMiddleware, (req, res) => {
  const recordId = Number(req.params.id);
  const db = readDb();
  const index = db.records.findIndex((item) => Number(item.id) === recordId);

  if (index < 0) {
    return res.status(404).json({ error: "Registro não encontrado." });
  }

  db.records.splice(index, 1);

  addLog(db, {
    action: "EXCLUIR",
    entity: "RECORDS",
    message: `Linha ${recordId} removida da planilha.`,
    user: req.auth.username
  });
  writeDb(db);

  res.json({ ok: true });
});

app.post(
  "/api/records/import",
  authMiddleware,
  upload.single("file"),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "Arquivo não enviado." });
    }

    const db = readDb();
    let parsed;
    try {
      parsed = JSON.parse(req.file.buffer.toString("utf8"));
    } catch (_error) {
      return res.status(400).json({ error: "JSON inválido." });
    }

    const incoming = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.records)
      ? parsed.records
      : null;

    if (!incoming) {
      return res.status(400).json({
        error:
          "Estrutura inválida. Envie um array de registros ou { \"records\": [...] }."
      });
    }

    let createdCount = 0;
    let updatedCount = 0;

    for (const item of incoming) {
      const maybeId = Number(item?.id);
      const existingIndex = Number.isFinite(maybeId)
        ? db.records.findIndex((rec) => Number(rec.id) === maybeId)
        : -1;

      let normalized;
      try {
        normalized = normalizeRecordInput(item, existingIndex >= 0 ? db.records[existingIndex] : null);
      } catch (error) {
        return res.status(400).json({
          error: `Erro na importação do item ${
            item?.id ?? "sem id"
          }: ${error.message}`
        });
      }

      if (existingIndex >= 0) {
        db.records[existingIndex] = {
          ...db.records[existingIndex],
          ...normalized,
          updatedAt: new Date().toISOString()
        };
        updatedCount += 1;
      } else {
        db.records.push({
          id: nextId(db.records),
          ...normalized,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
        createdCount += 1;
      }
    }

    addLog(db, {
      action: "IMPORTAR",
      entity: "RECORDS",
      message: `Importação JSON concluída: ${createdCount} criados, ${updatedCount} atualizados.`,
      user: req.auth.username
    });
    writeDb(db);

    return res.json({
      ok: true,
      created: createdCount,
      updated: updatedCount
    });
  }
);

app.get("/api/records/export/xlsm", authMiddleware, (req, res) => {
  const db = readDb();
  const headers = ["ID", "Codigo"];

  for (let i = 1; i <= 20; i += 1) {
    headers.push(`Coluna${String(i).padStart(2, "0")}`);
  }

  headers.push("CriadoEm");
  headers.push("AtualizadoEm");

  const rows = db.records
    .slice()
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((record) => {
      const line = [record.id, formatMaskedCode(record)];
      for (let i = 1; i <= 20; i += 1) {
        line.push(record[`coluna${String(i).padStart(2, "0")}`] || "");
      }
      line.push(record.createdAt || "");
      line.push(record.updatedAt || "");
      return line;
    });

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Planilha");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsm" });

  addLog(db, {
    action: "EXPORTAR",
    entity: "RECORDS",
    message: "Exportação XLSM da planilha realizada.",
    user: req.auth.username
  });
  writeDb(db);

  res.setHeader(
    "Content-Type",
    "application/vnd.ms-excel.sheet.macroEnabled.12"
  );
  res.setHeader("Content-Disposition", 'attachment; filename="planilha.xlsm"');
  res.send(buffer);
});

app.get("/api/logs", authMiddleware, (_req, res) => {
  const db = readDb();
  res.json(db.logs);
});

app.listen(PORT, () => {
  ensureDbFile();
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
