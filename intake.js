const exampleCsv = `message
"Ноутбук не заряжается. Сколько будет стоить ремонт?"
"Уронила телефон. Экран треснул, но всё работает. Можно сдать его завтра?"
"После обновления компьютер зависает на логотипе. Там рабочие файлы, их нельзя потерять."`;

const exampleResults = [
  {
    summary: "Ноутбук не заряжается. Клиент хочет узнать стоимость ремонта.",
    questions: ["Какая модель ноутбука?", "Включается ли он с подключённой зарядкой?"],
    draft: "Здравствуйте! Подскажите, пожалуйста, модель ноутбука и включается ли он при подключённой зарядке. Это поможет понять, с чего начать диагностику. Стоимость сможем назвать после проверки."
  },
  {
    summary: "После падения треснул экран телефона. Клиент хочет принести устройство завтра.",
    questions: ["Какая модель телефона?", "На какое время удобнее записаться?"],
    draft: "Здравствуйте! Напишите, пожалуйста, модель телефона и когда вам удобно подойти завтра. Проверим свободное время и уточним варианты ремонта для вашей модели."
  },
  {
    summary: "Компьютер не загружается после обновления.",
    priority: "Сохранить рабочие файлы.",
    questions: ["Какая операционная система?", "Есть ли резервная копия рабочих файлов?"],
    draft: "Здравствуйте! Уточните, пожалуйста, какая у вас операционная система и есть ли резервная копия файлов. При приёмке отметим, что сохранность данных в приоритете, и согласуем действия до начала работ."
  }
];

const elements = Object.fromEntries([
  "load-examples", "upload-csv", "ticket-list", "result-source", "status", "ticket-content",
  "ticket-message", "analyze", "result", "ticket-summary", "priority", "ticket-priority", "ticket-questions", "ticket-draft", "copy-draft"
].map(id => [id, document.getElementById(id)]));

let tickets = [];
let activeTicket;
let modelAvailable = false;

function csvRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let quoteClosed = false;

  const finishField = () => {
    row.push(field);
    field = "";
    quoteClosed = false;
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
        quoteClosed = true;
      } else {
        field += char;
      }
      continue;
    }

    if (char === delimiter) {
      finishField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      finishField();
      rows.push(row);
      row = [];
    } else if (char === '"' && field === "" && !quoteClosed) {
      quoted = true;
    } else if (char === '"' || (quoteClosed && char.trim())) {
      throw new Error("Проверь кавычки в CSV.");
    } else if (!quoteClosed) {
      field += char;
    }
  }

  if (quoted) throw new Error("В CSV остались незакрытые кавычки.");
  finishField();
  rows.push(row);
  return rows.filter(cells => cells.some(cell => cell.trim()));
}

function readMessages(csv) {
  let rows;
  let messageColumn = -1;
  for (const separator of [",", ";"]) {
    try {
      const parsed = csvRows(csv.replace(/^\uFEFF/, ""), separator);
      const column = parsed[0]?.findIndex(field => field.trim().toLowerCase() === "message");
      if (column >= 0 && parsed.every(row => row.length === parsed[0].length)) {
        rows = parsed;
        messageColumn = column;
        break;
      }
    } catch {
      // The same input may be valid with the other delimiter.
    }
  }

  if (!rows) throw new Error("Нужен CSV в UTF-8 со столбцом message. Проверь разделители и кавычки.");
  const messages = rows.slice(1).map(row => row[messageColumn].trim()).filter(Boolean);
  if (messages.length < 1 || messages.length > 50) throw new Error("В CSV должно быть от 1 до 50 сообщений.");
  if (messages.some(message => message.length > 2000)) throw new Error("Сообщение должно быть не длиннее 2 000 символов.");
  return messages;
}

function showTicket(ticket) {
  activeTicket = ticket;
  for (const [index, button] of Array.from(elements["ticket-list"].children).entries()) {
    button.setAttribute("aria-pressed", String(tickets[index] === ticket));
  }

  elements["ticket-content"].hidden = false;
  elements["ticket-message"].textContent = ticket.message;
  elements["result-source"].textContent = ticket.source || "";
  elements.analyze.hidden = !modelAvailable || Boolean(ticket.result);
  elements.analyze.disabled = ticket.loading;
  elements.result.hidden = !ticket.result;
  elements.status.textContent = ticket.status || (ticket.result || modelAvailable ? "" : "Сообщение импортировано. Живой разбор доступен на локальном сервере с API-ключом.");

  if (ticket.result) {
    elements["ticket-summary"].textContent = ticket.result.summary;
    elements.priority.hidden = !ticket.result.priority;
    elements["ticket-priority"].textContent = ticket.result.priority || "";
    elements["ticket-questions"].replaceChildren(...(ticket.result.questions.length ? ticket.result.questions : ["Дополнительных вопросов нет."]).map(question => {
      const item = document.createElement("li");
      item.textContent = question;
      return item;
    }));
    elements["ticket-draft"].value = ticket.result.draft;
  }
}

function showInbox(messages, demo = false) {
  tickets = messages.map((message, index) => ({
    message,
    result: demo ? { ...exampleResults[index] } : null,
    source: demo ? "Сохранённый пример" : "",
    loading: false
  }));
  elements["ticket-list"].replaceChildren(...tickets.map(ticket => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = ticket.message;
    button.addEventListener("click", () => showTicket(ticket));
    return button;
  }));
  showTicket(tickets[0]);
}

elements["load-examples"].addEventListener("click", () => showInbox(readMessages(exampleCsv), true));
elements["load-examples"].click();

elements["upload-csv"].addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  try {
    if (file.size > 200_000) throw new Error("Выбери CSV размером до 200 КБ.");
    showInbox(readMessages(await file.text()));
  } catch (error) {
    elements.status.textContent = error.message;
  }
});

elements["ticket-draft"].addEventListener("input", event => {
  activeTicket.result.draft = event.target.value;
});

elements["copy-draft"].addEventListener("click", async () => {
  const ticket = activeTicket;
  try {
    await navigator.clipboard.writeText(elements["ticket-draft"].value);
    if (activeTicket === ticket) elements.status.textContent = "Черновик скопирован.";
  } catch {
    if (activeTicket !== ticket) return;
    elements["ticket-draft"].select();
    elements.status.textContent = "Черновик выделен. Нажми Ctrl+C, чтобы скопировать.";
  }
});

elements.analyze.addEventListener("click", async () => {
  const ticket = activeTicket;
  if (!modelAvailable || ticket.loading || ticket.result) return;
  ticket.loading = true;
  ticket.status = "Разбираем сообщение…";
  showTicket(ticket);
  try {
    const response = await fetch("./api/intake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: ticket.message }),
      signal: AbortSignal.timeout(35_000)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    ticket.result = data;
    ticket.source = "Разбор моделью";
    ticket.status = "";
  } catch (error) {
    ticket.status = error.name === "TimeoutError" ? "Модель не успела ответить. Попробуй ещё раз." : "Разбор не получился. Проверь подключение модели и попробуй ещё раз.";
  } finally {
    ticket.loading = false;
    if (activeTicket === ticket) showTicket(ticket);
  }
});

if (location.protocol !== "file:" && ["localhost", "127.0.0.1"].includes(location.hostname)) {
  fetch("./api/intake", { signal: AbortSignal.timeout(2000) })
    .then(response => response.ok ? response.json() : null)
    .then(info => {
      modelAvailable = info?.enabled === true;
      if (modelAvailable) showTicket(activeTicket);
    })
    .catch(() => {});
}
