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
const transactionsStorageKey = "finance-2027-transactions";
const budgetsStorageKey = "finance-2027-budgets";
const remindersStorageKey = "finance-2027-reminders";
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
const transactionBudgetSelect = document.getElementById("transaction-budget");
const transactionCategorySelect = document.getElementById("transaction-category");
const budgetSelector = document.getElementById("budget-selector");
const agendaForm = document.getElementById("agenda-form");
const agendaList = document.getElementById("agenda-list");
const reminderDateInput = document.getElementById("reminder-date");
const appMessage = document.getElementById("app-message");
const seasonIndicator = document.getElementById("season-indicator");
let storageAvailable = true;
let editingTransactionId = null;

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

function loadBudgets() {
    try {
        const savedBudgets = localStorage.getItem(budgetsStorageKey);
        if (savedBudgets === null) {
            return [defaultBudget];
        }

        const parsedBudgets = JSON.parse(savedBudgets);
        if (!Array.isArray(parsedBudgets) || !parsedBudgets.every(isValidBudget)) {
            throw new TypeError("Le format des budgets sauvegardés est invalide.");
        }

        const normalizedBudgets = parsedBudgets.map((budget) => ({
            id: budget.id,
            name: budget.name,
            targetAmount: getBudgetTargetAmount(budget)
        }));
        return normalizedBudgets.some((budget) => budget.id === defaultBudget.id)
            ? normalizedBudgets
            : [defaultBudget, ...normalizedBudgets];
    } catch (error) {
        storageAvailable = false;
        console.error("Impossible de charger les budgets sauvegardés.", error);
        showMessage("Les budgets enregistrés sont indisponibles. Les nouvelles données ne seront pas conservées après fermeture.");
        return [defaultBudget];
    }
}

let budgets = loadBudgets();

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
            || budgets.some((budget) => budget.id === transaction.budgetId));
}

function loadTransactions() {
    try {
        const savedTransactions = localStorage.getItem(transactionsStorageKey);
        if (savedTransactions === null) {
            return [];
        }

        const parsedTransactions = JSON.parse(savedTransactions);
        if (!Array.isArray(parsedTransactions) || !parsedTransactions.every(isValidTransaction)) {
            throw new TypeError("Le format des transactions sauvegardées est invalide.");
        }

        return parsedTransactions.map((transaction) => ({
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
    } catch (error) {
        storageAvailable = false;
        console.error("Impossible de charger les transactions sauvegardées.", error);
        showMessage("Les transactions enregistrées sont indisponibles. Les nouvelles données ne seront pas conservées après fermeture.");
        return [];
    }
}

let transactions = loadTransactions();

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

function loadReminders() {
    try {
        const savedReminders = localStorage.getItem(remindersStorageKey);
        if (savedReminders === null) {
            return [];
        }

        const parsedReminders = JSON.parse(savedReminders);
        if (!Array.isArray(parsedReminders) || !parsedReminders.every(isValidReminder)) {
            throw new TypeError("Le format des rappels sauvegardés est invalide.");
        }

        return parsedReminders.map((reminder) => {
            const [year, month, day] = reminder.dueDate.split("-").map(Number);
            return {
                ...reminder,
                recurrenceDay: reminder.recurrenceDay || day,
                recurrenceMonth: reminder.recurrenceMonth || month
            };
        });
    } catch (error) {
        storageAvailable = false;
        console.error("Impossible de charger les rappels sauvegardés.", error);
        showMessage("Les rappels enregistrés sont indisponibles. Les nouvelles données ne seront pas conservées après fermeture.");
        return [];
    }
}

let reminders = loadReminders();

function saveBudgets(updatedBudgets) {
    if (!storageAvailable) {
        return false;
    }

    try {
        localStorage.setItem(budgetsStorageKey, JSON.stringify(updatedBudgets));
        return true;
    } catch (error) {
        storageAvailable = false;
        console.error("Impossible de sauvegarder les budgets.", error);
        return false;
    }
}

function saveTransactions(updatedTransactions) {
    if (!storageAvailable) {
        return false;
    }

    try {
        localStorage.setItem(transactionsStorageKey, JSON.stringify(updatedTransactions));
        return true;
    } catch (error) {
        storageAvailable = false;
        console.error("Impossible de sauvegarder les transactions.", error);
        return false;
    }
}

function saveReminders(updatedReminders) {
    if (!storageAvailable) {
        return false;
    }

    try {
        localStorage.setItem(remindersStorageKey, JSON.stringify(updatedReminders));
        return true;
    } catch (error) {
        storageAvailable = false;
        console.error("Impossible de sauvegarder les rappels.", error);
        return false;
    }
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
    return transactions
        .filter((transaction) => transaction.account === accountId)
        .reduce((totals, transaction) => {
            if (transaction.type === "income") {
                totals.income += transaction.amount;
            } else {
                totals.expenses += transaction.amount;
            }
            return totals;
        }, { income: 0, expenses: 0 });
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
            && normalizeText(transaction.description).startsWith("paie"))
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
        const balance = totals.income - totals.expenses;

        document.querySelectorAll(`[data-account="${account.id}"]`).forEach((card) => {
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

budgetForm.addEventListener("submit", (event) => {
    event.preventDefault();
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
    const saved = saveBudgets(budgets);
    renderBudgetOptions();
    budgetSelector.value = budget.id;
    renderBudgetView();
    budgetForm.reset();
    showMessage(saved
        ? "Budget ajouté et enregistré."
        : "Budget ajouté, mais le navigateur ne peut pas le conserver après fermeture.");
});

budgetTargetForm.addEventListener("submit", (event) => {
    event.preventDefault();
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
    const saved = saveBudgets(budgets);
    budgetTargetForm.reset();
    renderBudgetView();
    showMessage(saved
        ? "Objectif enregistré."
        : "Objectif mis à jour, mais le navigateur ne peut pas le conserver après fermeture.");
});

transactionForm.addEventListener("submit", (event) => {
    event.preventDefault();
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
    transactions = wasEditing
        ? transactions.map((item) => item.id === editingTransactionId ? transaction : item)
        : [...transactions, transaction];
    const saved = saveTransactions(transactions);
    renderTransactions();
    resetTransactionForm();
    showMessage(saved
        ? (wasEditing ? "Transaction modifiée et enregistrée." : "Transaction ajoutée et enregistrée.")
        : (wasEditing
            ? "Transaction modifiée, mais le navigateur ne peut pas conserver la modification après fermeture."
            : "Transaction ajoutée, mais le navigateur ne peut pas la conserver après fermeture."));
});

cancelEditButton.addEventListener("click", () => {
    resetTransactionForm();
    showMessage("");
});

document.querySelector(".transaction-grid").addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
        return;
    }

    const editButton = event.target.closest("button[data-edit-id]");
    if (editButton) {
        const transaction = transactions.find((item) => item.id === editButton.dataset.editId);
        if (transaction) {
            editTransaction(transaction);
        }
        return;
    }

    const deleteButton = event.target.closest("button[data-delete-id]");
    if (deleteButton) {
        if (editingTransactionId === deleteButton.dataset.deleteId) {
            resetTransactionForm();
        }

        transactions = transactions.filter((transaction) => transaction.id !== deleteButton.dataset.deleteId);
        const saved = saveTransactions(transactions);
        renderTransactions();
        showMessage(saved
            ? "Transaction supprimée."
            : "Transaction supprimée, mais la modification ne sera pas conservée après fermeture.");
    }
});

document.getElementById("transaction-category").addEventListener("change", renderCategoryReport);

document.getElementById("transaction-date").addEventListener("change", renderCategoryReport);

agendaForm.addEventListener("submit", (event) => {
    event.preventDefault();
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
    const saved = saveReminders(reminders);
    agendaForm.reset();
    reminderDateInput.value = todayLocalDate();
    renderAgenda();
    showMessage(saved
        ? "Rappel ajouté à l’agenda."
        : "Rappel ajouté, mais le navigateur ne peut pas le conserver après fermeture.");
});

agendaList.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
        return;
    }

    const completeButton = event.target.closest("button[data-complete-reminder-id]");
    if (completeButton) {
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

        const saved = saveReminders(reminders);
        renderAgenda();
        showMessage(saved
            ? "Rappel marqué comme effectué."
            : "Rappel mis à jour, mais le navigateur ne peut pas le conserver après fermeture.");
        return;
    }

    const deleteButton = event.target.closest("button[data-delete-reminder-id]");
    if (deleteButton) {
        reminders = reminders.filter((item) => item.id !== deleteButton.dataset.deleteReminderId);
        const saved = saveReminders(reminders);
        renderAgenda();
        showMessage(saved
            ? "Rappel supprimé."
            : "Rappel supprimé, mais la modification ne sera pas conservée après fermeture.");
    }
});

reminderDateInput.value = todayLocalDate();
updateSeasonalTheme();
scheduleSeasonUpdate();
renderTransactions();
renderAgenda();

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./service-worker.js").catch((error) => {
            console.error("Impossible d’activer le mode hors ligne.", error);
        });
    });
}
