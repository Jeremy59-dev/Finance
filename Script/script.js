const accounts = [
    { id: "jeremy", name: "Jeremy" },
    { id: "lea", name: "Léa" },
    { id: "commun", name: "Compte commun" }
];
const categories = [
    { id: "logement", name: "Logement" },
    { id: "impots", name: "Impôts" },
    { id: "courses", name: "Courses" },
    { id: "transport", name: "Transport" },
    { id: "sante", name: "Santé" },
    { id: "assurances", name: "Assurances" },
    { id: "abonnements", name: "Abonnements" },
    { id: "loisirs", name: "Loisirs" },
    { id: "autres", name: "Autres" }
];
const defaultBudget = { id: "taxe-fonciere", name: "Taxe Foncière", targetAmount: null };
const currency = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR"
});
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
const transactionForm = document.getElementById("transaction-form");
const budgetForm = document.getElementById("budget-form");
const budgetTargetForm = document.getElementById("budget-target-form");
const transactionSubmitButton = transactionForm.querySelector('[type="submit"]');
const cancelEditButton = document.getElementById("cancel-transaction-edit");
const transactionTypeSelect = transactionForm.elements.type;
const transactionAccountSelect = transactionForm.elements.account;
const transactionBudgetSelect = document.getElementById("transaction-budget");
const transactionCategorySelect = document.getElementById("transaction-category");
const transferOption = document.getElementById("transfer-option");
const transferCheckbox = document.getElementById("transfer-to-common");
const budgetSelector = document.getElementById("budget-selector");
const agendaForm = document.getElementById("agenda-form");
const agendaList = document.getElementById("agenda-list");
const reminderDateInput = document.getElementById("reminder-date");
const appMessage = document.getElementById("app-message");
const seasonIndicator = document.getElementById("season-indicator");
let editingTransactionId = null;
let budgets = [defaultBudget];
let transactions = [];
let reminders = [];
let cloudUpdatedAt = null;
let cloudWriteCount = 0;
let syncTimer = null;
let appIsConnected = false;
const authScreen = document.getElementById("auth-screen");
const loginForm = document.getElementById("login-form");
const loginButton = document.getElementById("login-button");
const authMessage = document.getElementById("auth-message");
const authSetupMessage = document.getElementById("auth-setup-message");
const app = document.getElementById("app");
const syncStatus = document.getElementById("sync-status");

function updateSeasonalTheme() {
    const currentDate = new Date();
    const month = currentDate.getMonth() + 1;
    const day = currentDate.getDate();
    let season;

    if ((month === 12 && day >= 21) || month === 1 || month === 2 || (month === 3 && day < 20)) {
        season = { id: "winter", label: "Hiver" };
    } else if (month === 3 || month === 4 || month === 5 || (month === 6 && day < 21)) {
        season = { id: "spring", label: "Printemps" };
    } else if (month === 6 || month === 7 || month === 8 || (month === 9 && day < 23)) {
        season = { id: "summer", label: "Été" };
    } else {
        season = { id: "autumn", label: "Automne" };
    }

    document.body.dataset.season = season.id;
    seasonIndicator.textContent = `Saison : ${season.label}`;
}

function scheduleSeasonUpdate() {
    const currentDate = new Date();
    const nextMidnight = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        currentDate.getDate() + 1
    );
    window.setTimeout(() => {
        updateSeasonalTheme();
        scheduleSeasonUpdate();
    }, nextMidnight - currentDate);
}

function showMessage(message) {
    appMessage.textContent = message;
    appMessage.hidden = !message;
}

function todayLocalDate() {
    const date = new Date();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
}

function normalizeText(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function isPropertyTaxDescription(description) {
    return /\btaxes?\s+foncieres?\b/.test(normalizeText(description));
}

function getDefaultCategory(description) {
    return isPropertyTaxDescription(description) ? "impots" : "autres";
}

function getBudgetTargetAmount(budget) {
    const targetAmount = budget.targetAmount === undefined ? budget.monthlyLimit : budget.targetAmount;
    return targetAmount === undefined ? null : targetAmount;
}

function isValidBudget(budget) {
    return budget !== null
        && typeof budget === "object"
        && typeof budget.id === "string"
        && typeof budget.name === "string"
        && (getBudgetTargetAmount(budget) === null
            || (Number.isFinite(getBudgetTargetAmount(budget)) && getBudgetTargetAmount(budget) > 0));
}

function isValidTransaction(transaction) {
    return transaction !== null
        && typeof transaction === "object"
        && typeof transaction.id === "string"
        && accounts.some((account) => account.id === transaction.account)
        && (transaction.type === "income" || transaction.type === "expense")
        && typeof transaction.description === "string"
        && Number.isFinite(transaction.amount)
        && transaction.amount > 0
        && (transaction.date === undefined || /^\d{4}-\d{2}-\d{2}$/.test(transaction.date))
        && (transaction.categoryId === undefined
            || transaction.categoryId === ""
            || categories.some((category) => category.id === transaction.categoryId))
        && (transaction.budgetId === undefined
            || transaction.budgetId === ""
            || budgets.some((budget) => budget.id === transaction.budgetId))
        && ((transaction.transferId === undefined && transaction.transferRole === undefined)
            || (typeof transaction.transferId === "string"
                && ((transaction.transferRole === "outgoing"
                        && transaction.type === "expense"
                        && transaction.account !== "commun")
                    || (transaction.transferRole === "incoming"
                        && transaction.type === "income"
                        && transaction.account === "commun"))));
}

function isValidReminder(reminder) {
    return reminder !== null
        && typeof reminder === "object"
        && typeof reminder.id === "string"
        && typeof reminder.title === "string"
        && /^\d{4}-\d{2}-\d{2}$/.test(reminder.dueDate)
        && ["none", "monthly", "yearly"].includes(reminder.recurrence)
        && (reminder.recurrenceDay === undefined
            || (Number.isInteger(reminder.recurrenceDay) && reminder.recurrenceDay >= 1 && reminder.recurrenceDay <= 31))
        && (reminder.recurrenceMonth === undefined
            || (Number.isInteger(reminder.recurrenceMonth) && reminder.recurrenceMonth >= 1 && reminder.recurrenceMonth <= 12))
        && (reminder.amount === null
            || (Number.isFinite(reminder.amount) && reminder.amount > 0));
}

function setSyncStatus(message) {
    syncStatus.textContent = message;
}

function applyCloudState(row) {
    const remoteBudgets = row ? row.budgets : [];
    const remoteTransactions = row ? row.transactions : [];
    const remoteReminders = row ? row.reminders : [];
    if (!Array.isArray(remoteBudgets) || !remoteBudgets.every(isValidBudget)) {
        throw new TypeError("Le format des budgets distants est invalide.");
    }

    const nextBudgets = remoteBudgets.map((budget) => ({
        id: budget.id,
        name: budget.name,
        targetAmount: getBudgetTargetAmount(budget)
    }));
    if (!nextBudgets.some((budget) => budget.id === defaultBudget.id)) {
        nextBudgets.unshift(defaultBudget);
    }

    const previousBudgets = budgets;
    budgets = nextBudgets;
    let nextTransactions;
    let nextReminders;
    try {
        if (!Array.isArray(remoteTransactions) || !remoteTransactions.every(isValidTransaction)) {
            throw new TypeError("Le format des transactions distantes est invalide.");
        }
        nextTransactions = remoteTransactions.map((transaction) => ({
            ...transaction,
            date: transaction.date || todayLocalDate(),
            categoryId: transaction.type === "expense"
                ? (transaction.categoryId || getDefaultCategory(transaction.description))
                : "",
            budgetId: transaction.budgetId
                || (transaction.type === "expense" && isPropertyTaxDescription(transaction.description)
                    ? defaultBudget.id
                    : "")
        }));

        if (!Array.isArray(remoteReminders) || !remoteReminders.every(isValidReminder)) {
            throw new TypeError("Le format des rappels distants est invalide.");
        }
        nextReminders = remoteReminders.map((reminder) => {
            const [year, month, day] = reminder.dueDate.split("-").map(Number);
            return {
                ...reminder,
                recurrenceDay: reminder.recurrenceDay || day,
                recurrenceMonth: reminder.recurrenceMonth || month
            };
        });
    } catch (error) {
        budgets = previousBudgets;
        throw error;
    }

    transactions = nextTransactions;
    reminders = nextReminders;
    cloudUpdatedAt = row ? row.updated_at : null;
    renderBudgetOptions();
    renderTransactions();
    renderAgenda();
}

async function saveCloudState() {
    const snapshot = {
        budgets: budgets.map((budget) => ({ ...budget })),
        transactions: transactions.map((transaction) => ({ ...transaction })),
        reminders: reminders.map((reminder) => ({ ...reminder }))
    };
    cloudWriteCount += 1;
    setSyncStatus("Synchronisation…");
    try {
        const savedRow = await FinanceCloud.saveState(snapshot, cloudUpdatedAt);
        cloudUpdatedAt = savedRow.updated_at;
        setSyncStatus("Synchronisé");
    } finally {
        cloudWriteCount -= 1;
    }
}

function preventConcurrentChange(event) {
    if (cloudWriteCount === 0) {
        return false;
    }
    event.preventDefault();
    showMessage("Une synchronisation est en cours. Attends sa fin avant de modifier les données.");
    return true;
}

async function persistChanges(successMessage) {
    try {
        await saveCloudState();
        showMessage(successMessage);
        return true;
    } catch (error) {
        console.error("Impossible de synchroniser les données financières.", error);
        setSyncStatus("Non synchronisé");
        if (error.code === "40001" || error.message.includes("STATE_CONFLICT")) {
            try {
                applyCloudState(await FinanceCloud.loadState());
                setSyncStatus("Synchronisé avec la version partagée");
                showMessage("L’autre appareil a modifié les données. La version partagée a été rechargée ; recommence l’action si nécessaire.");
            } catch (reloadError) {
                console.error("Impossible de recharger les données partagées.", reloadError);
                showMessage("Conflit de synchronisation : impossible de recharger les données partagées. Actualise la page avant de continuer.");
            }
        } else {
            showMessage("Échec de la synchronisation : cette modification n’a pas été confirmée dans la base partagée. Vérifie la connexion avant de continuer.");
        }
        return false;
    }
}

async function syncFromCloud() {
    if (!appIsConnected || cloudWriteCount > 0 || document.hidden) {
        return;
    }

    try {
        const row = await FinanceCloud.loadState();
        const remoteUpdatedAt = row ? row.updated_at : null;
        if (remoteUpdatedAt !== cloudUpdatedAt) {
            applyCloudState(row);
            setSyncStatus("Données partagées actualisées");
        } else {
            setSyncStatus("Synchronisé");
        }
    } catch (error) {
        console.error("Impossible d’actualiser les données partagées.", error);
        setSyncStatus("Connexion cloud indisponible");
    }
}

function startCloudSync() {
    if (syncTimer !== null) {
        window.clearInterval(syncTimer);
    }
    syncTimer = window.setInterval(syncFromCloud, 5000);
}

function renderBudgetOptions() {
    const selectedBudgetId = budgetSelector.value || defaultBudget.id;
    transactionBudgetSelect.replaceChildren(new Option("Sans budget", ""));
    budgetSelector.replaceChildren();

    budgets.forEach((budget) => {
        transactionBudgetSelect.add(new Option(budget.name, budget.id));
        budgetSelector.add(new Option(budget.name, budget.id));
    });

    budgetSelector.value = budgets.some((budget) => budget.id === selectedBudgetId)
        ? selectedBudgetId
        : budgets[0].id;
}

function getTotals(accountId) {
    const cycle = getPayCycleBounds();
    const accountTransactions = transactions.filter((transaction) => transaction.account === accountId);
    const carryover = accountTransactions
        .filter((transaction) => transaction.date < cycle.startDate)
        .reduce((balance, transaction) => balance
            + (transaction.type === "income" ? transaction.amount : -transaction.amount), 0);
    const cycleTransactions = accountTransactions.filter((transaction) => transaction.date >= cycle.startDate
        && transaction.date < cycle.nextStartDate);

    return cycleTransactions.reduce((totals, transaction) => {
        if (transaction.type === "income") {
            totals.income += transaction.amount;
        } else {
            totals.expenses += transaction.amount;
        }
        return totals;
    }, { carryover, income: 0, expenses: 0 });
}

function renderBudgetView() {
    const budget = budgets.find((item) => item.id === budgetSelector.value) || budgets[0];
    const saved = transactions
        .filter((transaction) => transaction.type === "expense" && transaction.budgetId === budget.id)
        .reduce((total, transaction) => total + transaction.amount, 0);

    document.getElementById("selected-budget-name").textContent = budget.name;
    document.getElementById("budget-saved").textContent = currency.format(saved);

    const targetElement = document.getElementById("budget-target");
    const remainingRow = document.getElementById("budget-remaining-row");
    const remainingLabel = document.getElementById("budget-remaining-label");
    const remainingElement = document.getElementById("budget-remaining");
    const progress = document.getElementById("budget-progress");
    const progressLabel = document.getElementById("budget-progress-label");
    const noLimitMessage = document.getElementById("budget-no-limit");

    if (budget.targetAmount === null) {
        targetElement.textContent = "Non défini";
        remainingRow.hidden = true;
        progress.hidden = true;
        progressLabel.hidden = true;
        noLimitMessage.hidden = false;
        budgetTargetForm.hidden = false;
        return;
    }

    const remaining = budget.targetAmount - saved;
    const percentage = Math.round((saved / budget.targetAmount) * 100);
    targetElement.textContent = currency.format(budget.targetAmount);
    remainingLabel.textContent = remaining < 0 ? "Épargne au-delà de l'objectif" : "À épargner";
    remainingElement.textContent = currency.format(Math.abs(remaining));
    remainingRow.hidden = false;
    progress.value = Math.min(percentage, 100);
    progress.classList.toggle("goal-complete", remaining <= 0);
    progress.hidden = false;
    progressLabel.textContent = `${percentage}% épargné`;
    progressLabel.classList.toggle("goal-complete", remaining <= 0);
    progressLabel.hidden = false;
    noLimitMessage.hidden = true;
    budgetTargetForm.hidden = true;
}

function createTransactionRow(transaction) {
    const item = document.createElement("li");
    item.className = "transaction-item";

    const details = document.createElement("div");
    details.className = "transaction-details";
    const description = document.createElement("span");
    description.textContent = transaction.description;
    const date = document.createElement("span");
    date.className = "transaction-date";
    date.textContent = transaction.date;
    const category = categories.find((item) => item.id === transaction.categoryId);
    if (transaction.type === "expense" && category) {
        const categoryLabel = document.createElement("span");
        categoryLabel.className = "transaction-category";
        categoryLabel.textContent = category.name;
        details.append(description, date, categoryLabel);
    } else {
        details.append(description, date);
    }
    if (transaction.transferRole === "incoming") {
        const transferLabel = document.createElement("span");
        transferLabel.className = "transaction-category";
        transferLabel.textContent = "À gérer depuis le compte débité";
        details.append(transferLabel);
        item.append(details);
        return item;
    }

    const amount = document.createElement("span");
    amount.className = transaction.type === "expense"
        ? "transaction-amount expense"
        : "transaction-amount";
    amount.textContent = `${transaction.type === "income" ? "+" : "−"}${currency.format(transaction.amount)}`;
    details.append(amount);

    const actions = document.createElement("div");
    actions.className = "transaction-actions";

    const editButton = document.createElement("button");
    editButton.className = "transaction-action edit-transaction";
    editButton.type = "button";
    editButton.dataset.editId = transaction.id;
    editButton.setAttribute("aria-label", `Modifier ${transaction.description}`);
    editButton.textContent = "Modifier";

    const deleteButton = document.createElement("button");
    deleteButton.className = "transaction-action delete-transaction";
    deleteButton.type = "button";
    deleteButton.dataset.deleteId = transaction.id;
    deleteButton.setAttribute("aria-label", `Supprimer ${transaction.description}`);
    deleteButton.textContent = "Supprimer";

    actions.append(editButton, deleteButton);
    item.append(details, actions);
    return item;
}

function updateTransactionsWithTransfer(currentTransactions, transaction, existingTransaction, isTransfer) {
    const existingTransferId = existingTransaction && typeof existingTransaction.transferId === "string"
        ? existingTransaction.transferId
        : null;
    const remainingTransactions = currentTransactions.filter((item) => {
        if (!existingTransaction) {
            return true;
        }
        return existingTransferId
            ? item.transferId !== existingTransferId
            : item.id !== existingTransaction.id;
    });

    if (!isTransfer) {
        return [...remainingTransactions, transaction];
    }

    const sourceAccount = accounts.find((account) => account.id === transaction.account);
    if (!sourceAccount || sourceAccount.id === "commun" || transaction.type !== "expense") {
        throw new TypeError("Un transfert vers le compte commun doit partir d’une dépense personnelle.");
    }

    const previousIncoming = existingTransferId
        ? currentTransactions.find((item) => item.transferId === existingTransferId
            && item.transferRole === "incoming")
        : null;
    const transferId = existingTransferId
        || `transfer-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const outgoingTransaction = {
        ...transaction,
        transferId,
        transferRole: "outgoing"
    };
    const incomingTransaction = {
        id: previousIncoming
            ? previousIncoming.id
            : `transfer-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        account: "commun",
        type: "income",
        description: `Transfert reçu de ${sourceAccount.name}`,
        amount: transaction.amount,
        date: transaction.date,
        categoryId: "",
        budgetId: "",
        transferId,
        transferRole: "incoming"
    };

    return [...remainingTransactions, outgoingTransaction, incomingTransaction];
}

function removeTransactionAndTransfer(currentTransactions, transactionId) {
    const transaction = currentTransactions.find((item) => item.id === transactionId);
    const transferId = transaction ? transaction.transferId : null;
    return currentTransactions.filter((item) => item.id !== transactionId
        && (!transferId || item.transferId !== transferId));
}

function resetTransactionForm() {
    editingTransactionId = null;
    transactionForm.reset();
    updateTransactionFields();
    document.getElementById("transaction-date").value = todayLocalDate();
    transactionSubmitButton.textContent = "Ajouter la transaction";
    cancelEditButton.hidden = true;
}

function updateTransactionFields() {
    const isExpense = transactionTypeSelect.value === "expense";
    const canTransferToCommon = isExpense && transactionAccountSelect.value !== "commun";
    transferOption.hidden = !canTransferToCommon;
    if (!canTransferToCommon) {
        transferCheckbox.checked = false;
    }
    transactionBudgetSelect.disabled = !isExpense;
    transactionCategorySelect.disabled = !isExpense;
    transactionCategorySelect.required = isExpense;
    if (isExpense
        && !transactionCategorySelect.value
        && isPropertyTaxDescription(transactionForm.elements.description.value)) {
        transactionCategorySelect.value = "impots";
    }
    if (!isExpense) {
        transactionBudgetSelect.value = "";
        transactionCategorySelect.value = "";
    }
}

function editTransaction(transaction) {
    editingTransactionId = transaction.id;
    transactionForm.elements.account.value = transaction.account;
    transactionForm.elements.type.value = transaction.type;
    updateTransactionFields();
    transactionForm.elements.budgetId.value = transaction.budgetId || "";
    transactionForm.elements.categoryId.value = transaction.categoryId || "";
    transactionForm.elements.description.value = transaction.description;
    transactionForm.elements.date.value = transaction.date;
    transactionForm.elements.amount.value = transaction.amount;
    transferCheckbox.checked = transaction.transferRole === "outgoing";
    transactionSubmitButton.textContent = "Enregistrer les modifications";
    cancelEditButton.hidden = false;
    showMessage(`Modification de « ${transaction.description} » en cours.`);
    transactionForm.scrollIntoView({ behavior: "smooth", block: "start" });
    transactionForm.elements.description.focus();
}

function dateForMonth(year, monthIndex, day) {
    const adjustedDay = Math.min(day, new Date(year, monthIndex + 1, 0).getDate());
    const date = new Date(year, monthIndex, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(adjustedDay).padStart(2, "0")}`;
}

function getPaydayDay() {
    const latestPay = transactions
        .filter((transaction) => transaction.type === "income"
            && (normalizeText(transaction.description).startsWith("paie")
                || normalizeText(transaction.description).startsWith("salaire")))
        .sort((first, second) => second.date.localeCompare(first.date))[0];

    return latestPay ? Number(latestPay.date.slice(-2)) : 1;
}

function getPayCycleBounds() {
    const [year, month] = todayLocalDate().split("-").map(Number);
    const payday = getPaydayDay();
    let cycleMonth = new Date(year, month - 1, 1);
    let startDate = dateForMonth(year, month - 1, payday);

    if (startDate > todayLocalDate()) {
        cycleMonth = new Date(year, month - 2, 1);
        startDate = dateForMonth(cycleMonth.getFullYear(), cycleMonth.getMonth(), payday);
    }

    const nextMonth = new Date(cycleMonth.getFullYear(), cycleMonth.getMonth() + 1, 1);
    const nextStartDate = dateForMonth(nextMonth.getFullYear(), nextMonth.getMonth(), payday);
    const [endYear, endMonth, endDay] = nextStartDate.split("-").map(Number);
    const endDate = new Date(endYear, endMonth - 1, endDay - 1);
    const formattedEndDate = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, "0")}-${String(endDate.getDate()).padStart(2, "0")}`;

    return { startDate, endDate: formattedEndDate, nextStartDate };
}

function getCycleStartForDate(dateString, payday) {
    const [year, month] = dateString.split("-").map(Number);
    let startDate = dateForMonth(year, month - 1, payday);
    if (dateString < startDate) {
        const previousMonth = new Date(year, month - 2, 1);
        startDate = dateForMonth(previousMonth.getFullYear(), previousMonth.getMonth(), payday);
    }
    return startDate;
}

function getNextCycleStart(startDate, payday) {
    const [year, month] = startDate.split("-").map(Number);
    const nextMonth = new Date(year, month, 1);
    return dateForMonth(nextMonth.getFullYear(), nextMonth.getMonth(), payday);
}

function getPreviousDate(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);
    const previousDate = new Date(year, month - 1, day - 1);
    return `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, "0")}-${String(previousDate.getDate()).padStart(2, "0")}`;
}

function formatLocalDate(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}

function renderAccountHistory() {
    const historyBody = document.getElementById("account-history");
    historyBody.replaceChildren();

    if (transactions.length === 0) {
        const row = document.createElement("tr");
        const message = document.createElement("td");
        message.className = "history-empty";
        message.colSpan = 5;
        message.textContent = "Aucune transaction enregistrée.";
        row.append(message);
        historyBody.append(row);
        return;
    }

    const payday = getPaydayDay();
    const currentCycleStart = getPayCycleBounds().startDate;
    const asOfDate = todayLocalDate();
    const recordedTransactions = transactions.filter((transaction) => transaction.date <= asOfDate);
    const firstTransactionDate = recordedTransactions
        .map((transaction) => transaction.date)
        .sort()[0] || currentCycleStart;
    let cycleStart = getCycleStartForDate(firstTransactionDate, payday);
    if (cycleStart > currentCycleStart) {
        cycleStart = currentCycleStart;
    }

    const closingBalances = Object.fromEntries(accounts.map((account) => [account.id, 0]));
    const history = [];
    while (cycleStart <= currentCycleStart) {
        const nextCycleStart = getNextCycleStart(cycleStart, payday);
        accounts.forEach((account) => {
            const cycleTransactions = recordedTransactions.filter((transaction) => transaction.account === account.id
                && transaction.date >= cycleStart
                && transaction.date < nextCycleStart);
            const totals = cycleTransactions.reduce((sum, transaction) => {
                if (transaction.type === "income") {
                    sum.income += transaction.amount;
                } else {
                    sum.expenses += transaction.amount;
                }
                return sum;
            }, { income: 0, expenses: 0 });
            closingBalances[account.id] += totals.income - totals.expenses;
            history.push({
                cycleStart,
                cycleEnd: formatLocalDate(getPreviousDate(nextCycleStart)),
                account: account.name,
                income: totals.income,
                expenses: totals.expenses,
                balance: closingBalances[account.id]
            });
        });
        cycleStart = nextCycleStart;
    }

    history.sort((first, second) => second.cycleStart.localeCompare(first.cycleStart)
        || accounts.findIndex((account) => account.name === first.account)
            - accounts.findIndex((account) => account.name === second.account));
    history.forEach((entry) => {
        const row = document.createElement("tr");
        const values = [
            `${formatLocalDate(entry.cycleStart)} – ${entry.cycleEnd}${entry.cycleStart === currentCycleStart ? " (en cours)" : ""}`,
            entry.account,
            currency.format(entry.income),
            currency.format(entry.expenses),
            `${entry.balance > 0 ? "+" : ""}${currency.format(entry.balance)}`
        ];
        values.forEach((value, index) => {
            const cell = document.createElement("td");
            cell.textContent = value;
            if (index === 4 && entry.balance > 0) {
                cell.className = "history-positive";
            } else if (index === 4 && entry.balance < 0) {
                cell.className = "history-negative";
            }
            row.append(cell);
        });
        historyBody.append(row);
    });
}

function renderCategoryReport() {
    const cycle = getPayCycleBounds();
    const cycleExpenses = transactions.filter((transaction) => transaction.type === "expense"
        && transaction.date >= cycle.startDate
        && transaction.date < cycle.nextStartDate);
    const total = cycleExpenses.reduce((sum, transaction) => sum + transaction.amount, 0);

    document.getElementById("category-period").textContent =
        `Cycle de paie du ${formatLocalDate(cycle.startDate)} au ${formatLocalDate(cycle.endDate)}.`;
    document.getElementById("category-total").textContent = currency.format(total);

    const report = document.getElementById("category-report");
    report.replaceChildren();
    categories.forEach((category) => {
        const amount = cycleExpenses
            .filter((transaction) => transaction.categoryId === category.id)
            .reduce((sum, transaction) => sum + transaction.amount, 0);
        const percentage = total === 0 ? 0 : (amount / total) * 100;
        const item = document.createElement("li");
        item.className = "category-row";

        const heading = document.createElement("div");
        heading.className = "category-row-heading";
        const name = document.createElement("strong");
        name.textContent = category.name;
        const value = document.createElement("span");
        value.textContent = `${currency.format(amount)} · ${percentage.toLocaleString("fr-FR", {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1
        })}%`;
        heading.append(name, value);

        const progress = document.createElement("progress");
        progress.className = "category-progress";
        progress.max = 100;
        progress.value = percentage;
        progress.setAttribute("aria-label", `Part des dépenses pour ${category.name}`);
        item.append(heading, progress);
        report.append(item);
    });
}

function nextRecurringDate(reminder) {
    const [year, month] = reminder.dueDate.split("-").map(Number);
    if (reminder.recurrence === "monthly") {
        const nextDate = new Date(year, month, 1);
        return dateForMonth(nextDate.getFullYear(), nextDate.getMonth(), reminder.recurrenceDay);
    }

    return dateForMonth(year + 1, reminder.recurrenceMonth - 1, reminder.recurrenceDay);
}

function renderAgenda() {
    const today = todayLocalDate();
    agendaList.replaceChildren();
    const sortedReminders = [...reminders].sort((first, second) => first.dueDate.localeCompare(second.dueDate));

    if (sortedReminders.length === 0) {
        const emptyMessage = document.createElement("li");
        emptyMessage.className = "agenda-empty";
        emptyMessage.textContent = "Aucune échéance ou aucun rappel.";
        agendaList.append(emptyMessage);
        return;
    }

    sortedReminders.forEach((reminder) => {
        const item = document.createElement("li");
        item.className = `agenda-item${reminder.dueDate < today ? " overdue" : ""}`;
        const details = document.createElement("div");
        details.className = "agenda-details";
        const title = document.createElement("strong");
        title.textContent = reminder.title;
        const date = document.createElement("span");
        date.className = "agenda-date";
        date.textContent = `${reminder.dueDate < today ? "En retard · " : ""}${formatLocalDate(reminder.dueDate)}`;
        const information = document.createElement("span");
        information.className = "agenda-recurrence";
        const recurrenceLabel = reminder.recurrence === "monthly"
            ? "Tous les mois"
            : reminder.recurrence === "yearly" ? "Chaque année" : "Ponctuel";
        information.textContent = reminder.amount === null
            ? recurrenceLabel
            : `${currency.format(reminder.amount)} · ${recurrenceLabel}`;
        details.append(title, date, information);

        const actions = document.createElement("div");
        actions.className = "agenda-actions";
        const doneButton = document.createElement("button");
        doneButton.className = "transaction-action edit-transaction";
        doneButton.type = "button";
        doneButton.dataset.completeReminderId = reminder.id;
        doneButton.textContent = "Effectué";
        doneButton.setAttribute("aria-label", `Marquer comme effectué : ${reminder.title}`);
        const deleteButton = document.createElement("button");
        deleteButton.className = "transaction-action delete-transaction";
        deleteButton.type = "button";
        deleteButton.dataset.deleteReminderId = reminder.id;
        deleteButton.textContent = "Supprimer";
        deleteButton.setAttribute("aria-label", `Supprimer le rappel ${reminder.title}`);
        actions.append(doneButton, deleteButton);
        item.append(details, actions);
        agendaList.append(item);
    });
}

function renderTransactions() {
    accounts.forEach((account) => {
        const totals = getTotals(account.id);
        const balance = totals.carryover + totals.income - totals.expenses;

        document.querySelectorAll(`[data-account="${account.id}"]`).forEach((card) => {
            card.querySelector("[data-carryover]").textContent = currency.format(totals.carryover);
            card.querySelector("[data-income]").textContent = currency.format(totals.income);
            card.querySelector("[data-expenses]").textContent = currency.format(totals.expenses);

            const balanceElement = card.querySelector("[data-balance]");
            balanceElement.textContent = `${balance > 0 ? "+" : ""}${currency.format(balance)}`;
            balanceElement.classList.toggle("balance-positive", balance > 0);
            balanceElement.classList.toggle("balance-negative", balance < 0);
        });

        const list = document.querySelector(`.transaction-card[data-account="${account.id}"] .transaction-list`);
        list.replaceChildren();
        const accountTransactions = transactions.filter((transaction) => transaction.account === account.id);
        if (accountTransactions.length === 0) {
            const emptyMessage = document.createElement("li");
            emptyMessage.className = "empty-transactions";
            emptyMessage.textContent = "Aucune transaction enregistrée.";
            list.append(emptyMessage);
            return;
        }

        accountTransactions.forEach((transaction) => list.append(createTransactionRow(transaction)));
    });

    renderBudgetView();
    renderCategoryReport();
    renderAccountHistory();
}

function selectTab(selectedTab, moveFocus) {
    tabs.forEach((tab) => {
        const isSelected = tab === selectedTab;
        tab.setAttribute("aria-selected", String(isSelected));
        tab.tabIndex = isSelected ? 0 : -1;
        document.getElementById(tab.getAttribute("aria-controls")).hidden = !isSelected;
    });

    if (moveFocus) {
        selectedTab.focus();
    }
}

tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab, false));
    tab.addEventListener("keydown", (event) => {
        let nextIndex;
        if (event.key === "ArrowDown" || event.key === "ArrowRight") {
            nextIndex = (index + 1) % tabs.length;
        } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
            nextIndex = (index - 1 + tabs.length) % tabs.length;
        } else if (event.key === "Home") {
            nextIndex = 0;
        } else if (event.key === "End") {
            nextIndex = tabs.length - 1;
        } else {
            return;
        }

        event.preventDefault();
        selectTab(tabs[nextIndex], true);
    });
});

budgetSelector.addEventListener("change", renderBudgetView);
transactionTypeSelect.addEventListener("change", updateTransactionFields);
transactionAccountSelect.addEventListener("change", updateTransactionFields);
transactionForm.elements.description.addEventListener("input", () => {
    if (transactionTypeSelect.value === "expense"
        && !transactionCategorySelect.value
        && isPropertyTaxDescription(transactionForm.elements.description.value)) {
        transactionCategorySelect.value = "impots";
    }
});
document.getElementById("transaction-date").value = todayLocalDate();
renderBudgetOptions();
updateTransactionFields();

budgetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (preventConcurrentChange(event)) {
        return;
    }
    if (!budgetForm.reportValidity()) {
        return;
    }

    const formData = new FormData(budgetForm);
    const name = formData.get("name").trim();
    const targetAmount = Number(formData.get("targetAmount"));
    if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
        showMessage("Saisissez un nom et un montant à payer supérieur à zéro.");
        return;
    }

    if (budgets.some((budget) => normalizeText(budget.name) === normalizeText(name))) {
        showMessage("Un budget portant ce nom existe déjà.");
        return;
    }

    const budget = {
        id: `budget-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name,
        targetAmount
    };
    budgets = [...budgets, budget];
    renderBudgetOptions();
    budgetSelector.value = budget.id;
    renderBudgetView();
    budgetForm.reset();
    await persistChanges("Budget ajouté et synchronisé.");
});

budgetTargetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (preventConcurrentChange(event)) {
        return;
    }
    if (!budgetTargetForm.reportValidity()) {
        return;
    }

    const targetAmount = Number(new FormData(budgetTargetForm).get("targetAmount"));
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
        showMessage("Saisissez un montant à payer supérieur à zéro.");
        return;
    }

    budgets = budgets.map((budget) => budget.id === budgetSelector.value
        ? { ...budget, targetAmount }
        : budget);
    budgetTargetForm.reset();
    renderBudgetView();
    await persistChanges("Objectif synchronisé.");
});

transactionForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (preventConcurrentChange(event)) {
        return;
    }
    if (!transactionForm.reportValidity()) {
        return;
    }

    const formData = new FormData(transactionForm);
    const description = formData.get("description").trim();
    const type = formData.get("type");
    const transaction = {
        id: editingTransactionId || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        account: formData.get("account"),
        type,
        description,
        amount: Number(formData.get("amount")),
        date: formData.get("date"),
        categoryId: type === "expense"
            ? (formData.get("categoryId") || getDefaultCategory(description))
            : "",
        budgetId: type === "expense"
            ? (formData.get("budgetId")
                || (isPropertyTaxDescription(description) ? defaultBudget.id : ""))
            : ""
    };

    if (!transaction.description || !Number.isFinite(transaction.amount) || transaction.amount <= 0) {
        showMessage("Saisissez une description et un montant supérieur à zéro.");
        return;
    }

    const wasEditing = editingTransactionId !== null;
    const existingTransaction = wasEditing
        ? transactions.find((item) => item.id === editingTransactionId)
        : null;
    if (wasEditing && !existingTransaction) {
        resetTransactionForm();
        showMessage("Cette transaction n’existe plus dans les données partagées. Actualise la page avant de continuer.");
        return;
    }
    const wasTransfer = Boolean(existingTransaction && typeof existingTransaction.transferId === "string");
    const isTransfer = transferCheckbox.checked && type === "expense" && transaction.account !== "commun";
    transactions = updateTransactionsWithTransfer(transactions, transaction, existingTransaction, isTransfer);
    renderTransactions();
    resetTransactionForm();
    await persistChanges(isTransfer
        ? "Dépense enregistrée et revenu correspondant ajouté au compte commun."
        : (wasTransfer
            ? "Transaction modifiée et transfert associé supprimé."
            : (wasEditing
                ? "Transaction modifiée et synchronisée."
                : "Transaction ajoutée et synchronisée.")));
});

cancelEditButton.addEventListener("click", () => {
    resetTransactionForm();
    showMessage("");
});

document.querySelector(".transaction-grid").addEventListener("click", async (event) => {
    if (!(event.target instanceof Element)) {
        return;
    }

    const editButton = event.target.closest("button[data-edit-id]");
    if (editButton) {
        if (preventConcurrentChange(event)) {
            return;
        }
        const transaction = transactions.find((item) => item.id === editButton.dataset.editId);
        if (transaction) {
            editTransaction(transaction);
        }
        return;
    }

    const deleteButton = event.target.closest("button[data-delete-id]");
    if (deleteButton) {
        if (preventConcurrentChange(event)) {
            return;
        }
        if (editingTransactionId === deleteButton.dataset.deleteId) {
            resetTransactionForm();
        }

        const deletedTransaction = transactions.find((transaction) => transaction.id === deleteButton.dataset.deleteId);
        const deletedTransferId = deletedTransaction ? deletedTransaction.transferId : null;
        transactions = removeTransactionAndTransfer(transactions, deleteButton.dataset.deleteId);
        renderTransactions();
        await persistChanges(deletedTransferId
            ? "Dépense et revenu lié supprimés et synchronisés."
            : "Transaction supprimée et synchronisée.");
    }
});

document.getElementById("transaction-category").addEventListener("change", renderCategoryReport);

document.getElementById("transaction-date").addEventListener("change", renderCategoryReport);

agendaForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (preventConcurrentChange(event)) {
        return;
    }
    if (!agendaForm.reportValidity()) {
        return;
    }

    const formData = new FormData(agendaForm);
    const amountValue = formData.get("amount");
    const amount = amountValue === "" ? null : Number(amountValue);
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
        showMessage("Le montant du rappel doit être supérieur à zéro.");
        return;
    }

    const reminder = {
        id: `reminder-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        title: formData.get("title").trim(),
        dueDate: formData.get("dueDate"),
        amount,
        recurrence: formData.get("recurrence"),
        recurrenceDay: Number(formData.get("dueDate").slice(-2)),
        recurrenceMonth: Number(formData.get("dueDate").slice(5, 7))
    };
    if (!reminder.title) {
        showMessage("Saisissez un titre pour le rappel.");
        return;
    }

    reminders = [...reminders, reminder];
    agendaForm.reset();
    reminderDateInput.value = todayLocalDate();
    renderAgenda();
    await persistChanges("Rappel ajouté et synchronisé.");
});

agendaList.addEventListener("click", async (event) => {
    if (!(event.target instanceof Element)) {
        return;
    }

    const completeButton = event.target.closest("button[data-complete-reminder-id]");
    if (completeButton) {
        if (preventConcurrentChange(event)) {
            return;
        }
        const reminder = reminders.find((item) => item.id === completeButton.dataset.completeReminderId);
        if (!reminder) {
            return;
        }

        if (reminder.recurrence === "none") {
            reminders = reminders.filter((item) => item.id !== reminder.id);
        } else {
            let dueDate = nextRecurringDate(reminder);
            do {
                if (dueDate >= todayLocalDate()) {
                    break;
                }
                dueDate = nextRecurringDate({ ...reminder, dueDate });
            } while (dueDate < todayLocalDate());
            reminders = reminders.map((item) => item.id === reminder.id ? { ...item, dueDate } : item);
        }

        renderAgenda();
        await persistChanges("Rappel marqué comme effectué et synchronisé.");
        return;
    }

    const deleteButton = event.target.closest("button[data-delete-reminder-id]");
    if (deleteButton) {
        if (preventConcurrentChange(event)) {
            return;
        }
        reminders = reminders.filter((item) => item.id !== deleteButton.dataset.deleteReminderId);
        renderAgenda();
        await persistChanges("Rappel supprimé et synchronisé.");
    }
});

reminderDateInput.value = todayLocalDate();
updateSeasonalTheme();
scheduleSeasonUpdate();
renderTransactions();
renderAgenda();

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!FinanceCloud.isConfigured()) {
        authMessage.textContent = "La connexion cloud n’est pas configurée.";
        return;
    }

    loginButton.disabled = true;
    authMessage.textContent = "Connexion…";
    const formData = new FormData(loginForm);
    try {
        await FinanceCloud.signIn(formData.get("email"), formData.get("password"));
    } catch (error) {
        console.error("Échec de l’authentification à Finance.", error);
        authMessage.textContent = "Connexion impossible. Vérifie l’adresse e-mail, le mot de passe et la configuration Supabase.";
        loginButton.disabled = false;
        return;
    }
    await startCloudSession();
    loginButton.disabled = false;
});

document.getElementById("logout-button").addEventListener("click", async () => {
    if (cloudWriteCount > 0) {
        showMessage("Attends la fin de la synchronisation avant de te déconnecter.");
        return;
    }

    appIsConnected = false;
    if (syncTimer !== null) {
        window.clearInterval(syncTimer);
        syncTimer = null;
    }
    app.hidden = true;
    authScreen.hidden = false;
    try {
        await FinanceCloud.signOut();
        authMessage.textContent = "Déconnecté.";
    } catch (error) {
        console.error("La session n’a pas pu être invalidée sur le serveur.", error);
        authMessage.textContent = "Déconnecté sur cet appareil, mais la session n’a pas pu être invalidée sur le serveur.";
    }
});

async function startCloudSession() {
    try {
        const row = await FinanceCloud.loadState();
        applyCloudState(row);
        appIsConnected = true;
        app.hidden = false;
        authScreen.hidden = true;
        authMessage.textContent = "";
        setSyncStatus("Synchronisé");
        startCloudSync();
    } catch (error) {
        appIsConnected = false;
        app.hidden = true;
        authScreen.hidden = false;
        console.error("Impossible de charger les données partagées.", error);
        authMessage.textContent = "Connexion réussie, mais les données partagées n’ont pas pu être chargées. Vérifie le schéma et les autorisations Supabase.";
    }
}

if (!FinanceCloud.isConfigured()) {
    authSetupMessage.hidden = false;
    authSetupMessage.textContent = "Configure d’abord l’URL du projet et sa clé publique dans supabase-config.js. N’utilise jamais la clé service_role.";
    loginButton.disabled = true;
} else {
    try {
        if (FinanceCloud.hasSession()) {
            loginButton.disabled = true;
            startCloudSession().then(() => loginButton.disabled = false);
        }
    } catch (error) {
        console.error("Impossible de lire la session locale.", error);
        authMessage.textContent = "La session locale est invalide. Connecte-toi à nouveau.";
    }
}

document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
        syncFromCloud();
    }
});

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./service-worker.js").catch((error) => {
            console.error("Impossible d’activer le mode hors ligne.", error);
        });
    });
}
