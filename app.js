import { supabase, supabaseConfigError } from "./src/supabase";

const STORAGE_KEY = "himaya-system-v1";
const USERS_KEY = "himaya-users-v1";
const SESSION_KEY = "himaya-session-v1";
const THEME_KEY = "himaya-theme-v1";

const INITIAL_CATEGORIES = [
  { id: "CAT1", name: "Hardware" },
  { id: "CAT2", name: "Agricultural" },
  { id: "CAT3", name: "Poultry" }
];

function createEmptyState() {
  return {
    categories: structuredClone(INITIAL_CATEGORIES),
    items: [],
    customers: [],
    sales: [],
    journal: []
  };
}

function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeState(saved) {
  const normalized = saved && typeof saved === "object" ? saved : createEmptyState();
  const categories = Array.isArray(normalized.categories)
    ? normalized.categories
    : structuredClone(INITIAL_CATEGORIES);
  const legacyCategoryMap = { Groceries: "Agricultural", Household: "Hardware", General: "Poultry" };
  normalized.categories = categories.map(category => {
    category = category && typeof category === "object" ? category : {};
    const requiredCategory = INITIAL_CATEGORIES.find(required => required.id === category.id);
    const normalizedName = String(category.name || "").trim();
    const legacyName = legacyCategoryMap[normalizedName] || normalizedName;
    return {
      ...category,
      id: String(category.id || uid("CAT")),
      name: legacyName || requiredCategory?.name || "Uncategorized"
    };
  });
  INITIAL_CATEGORIES.forEach(required => {
    if (!normalized.categories.some(category => category.name === required.name || category.id === required.id)) {
      normalized.categories.push({ ...required });
    }
  });
  normalized.items = (Array.isArray(normalized.items) ? normalized.items : []).map(item => {
    item = item && typeof item === "object" ? item : {};
    return {
    ...item,
    id: String(item.id || uid("I")),
    description: String(item.description || "").trim(),
    categoryId: String(item.categoryId || ""),
    image: typeof item.image === "string" ? item.image : "",
    unit: String(item.unit || ""),
    quantity: Math.max(0, toNumber(item.quantity)),
    price: Math.max(0, toNumber(item.price)),
    reorder: Math.max(0, toNumber(item.reorder))
    };
  });
  normalized.customers = (Array.isArray(normalized.customers) ? normalized.customers : []).map(customer => {
    customer = customer && typeof customer === "object" ? customer : {};
    return {
    ...customer,
    id: String(customer.id || uid("C")),
    name: String(customer.name || "").trim(),
    account: String(customer.account || "").trim(),
    address: String(customer.address || ""),
    phone: String(customer.phone || ""),
    email: String(customer.email || ""),
    borrowed: Math.max(0, toNumber(customer.borrowed)),
    creditedDate: String(customer.creditedDate || ""),
    signature: String(customer.signature || ""),
    documents: customer.documents && typeof customer.documents === "object" ? customer.documents : {},
    repayments: (Array.isArray(customer.repayments) ? customer.repayments : []).map(payment => {
      payment = payment && typeof payment === "object" ? payment : {};
      return {
      ...payment,
      id: String(payment.id || uid("P")),
      date: String(payment.date || ""),
      amount: Math.max(0, toNumber(payment.amount)),
      method: String(payment.method || ""),
      specific: String(payment.specific || "")
      };
    }),
    items: (Array.isArray(customer.items) ? customer.items : []).map(item => {
      item = item && typeof item === "object" ? item : {};
      return {
      ...item,
      description: String(item.description || "").trim(),
      quantity: Math.max(0, toNumber(item.quantity)),
      unit: String(item.unit || ""),
      subtotal: Math.max(0, toNumber(item.subtotal)),
      interestRate: Math.max(0, toNumber(item.interestRate)),
      total: Math.max(0, toNumber(item.total))
      };
    })
    };
  });
  normalized.sales = (Array.isArray(normalized.sales) ? normalized.sales : []).map(sale => {
    sale = sale && typeof sale === "object" ? sale : {};
    return {
    ...sale,
    receipt: String(sale.receipt || ""),
    date: String(sale.date || ""),
    customerId: String(sale.customerId || ""),
    customerName: String(sale.customerName || "Walk-in"),
    payment: String(sale.payment || "Cash"),
    subtotal: Math.max(0, toNumber(sale.subtotal)),
    tax: Math.max(0, toNumber(sale.tax)),
    discount: Math.max(0, toNumber(sale.discount)),
    total: Math.max(0, toNumber(sale.total)),
    lines: (Array.isArray(sale.lines) ? sale.lines : []).map(line => {
      line = line && typeof line === "object" ? line : {};
      return {
      ...line,
      itemId: String(line.itemId || ""),
      description: String(line.description || ""),
      quantity: Math.max(0, toNumber(line.quantity)),
      unit: String(line.unit || ""),
      price: Math.max(0, toNumber(line.price)),
      cost: Math.max(0, toNumber(line.cost))
      };
    })
    };
  });
  normalized.journal = (Array.isArray(normalized.journal) ? normalized.journal : []).map(entry => {
    entry = entry && typeof entry === "object" ? entry : {};
    return {
    ...entry,
    id: String(entry.id || uid("J")),
    date: String(entry.date || ""),
    reference: String(entry.reference || ""),
    account: String(entry.account || ""),
    description: String(entry.description || ""),
    debit: Math.max(0, toNumber(entry.debit)),
    credit: Math.max(0, toNumber(entry.credit))
    };
  });
  return normalized;
}

let state = loadState();
let editingCustomerId = null;
let editingCategoryId = null;
let editingMemberUsername = null;
let activeView = "dashboard";
let currentUser = null;
let customerDocumentData = {};
let itemImageData = "";
let selectedJournalIds = new Set();
let selectedFinancialAccounts = new Set();

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved ? normalizeState(saved) : createEmptyState();
  } catch (error) {
    console.error("Unable to load saved Himaya data.", error);
    return createEmptyState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Unable to save Himaya data.", error);
    showToast("Unable to save changes. Browser storage may be full.");
    throw error;
  }
}

function money(value) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value) || 0);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
}

function uid(prefix) {
  return `${prefix}${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2200);
}

function navigate(view) {
  activeView = view;
  document.querySelectorAll(".view").forEach(el => el.classList.toggle("active", el.id === view));
  document.querySelectorAll(".nav-btn").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  document.getElementById("pageTitle").textContent = view === "pos" ? "Point of Sale" : view.charAt(0).toUpperCase() + view.slice(1);
  if (view === "dashboard") renderDashboard();
  if (view === "pos") renderPos();
  if (view === "inventory") renderInventory();
  if (view === "customers") renderCustomers();
  if (view === "journal") renderJournal();
  if (view === "financial") renderFinancial();
  if (view === "members") renderMembers();
  if (view === "codebackup") document.getElementById("codeBackupStatus").textContent = "";
  applySearch(document.getElementById("globalSearch").value);
}

function applySearch(query) {
  const term = query.trim().toLowerCase();
  const view = document.getElementById(activeView);
  if (!view) return;
  view.querySelectorAll("tbody").forEach(tbody => {
    [...tbody.children].forEach(row => {
      row.hidden = Boolean(term) && !row.textContent.toLowerCase().includes(term);
    });
  });
  if (activeView === "dashboard") {
    document.querySelectorAll("#lowStockList .compact-item").forEach(row => {
      row.hidden = Boolean(term) && !row.textContent.toLowerCase().includes(term);
    });
  }
  if (activeView === "customers") {
    document.querySelectorAll(".customer-account").forEach(account => {
      account.hidden = Boolean(term) && !account.textContent.toLowerCase().includes(term);
    });
  }
}

function renderDashboard() {
  const inventoryValue = state.items.reduce((sum, item) => sum + item.quantity * item.price, 0);
  const today = new Date().toISOString().slice(0, 10);
  const todaySales = state.sales.filter(s => s.date.slice(0, 10) === today).reduce((sum, s) => sum + s.total, 0);
  const balances = state.customers.reduce((sum, c) =>
    sum + Math.max(0, c.borrowed - c.repayments.reduce((paid, p) => paid + p.amount, 0)), 0);
  const low = state.items.filter(i => i.quantity <= i.reorder);
  document.getElementById("dashInventoryValue").textContent = money(inventoryValue);
  document.getElementById("dashSales").textContent = money(todaySales);
  document.getElementById("dashBalances").textContent = money(balances);
  document.getElementById("dashLowStock").textContent = low.length;
  document.getElementById("lowStockBadge").textContent = low.length;
  document.getElementById("lowStockDropdown").innerHTML = low.length
    ? low.map(i => `<div class="notification-item"><span>${escapeHtml(i.description)}</span><strong>${i.quantity} ${escapeHtml(i.unit)}</strong></div>`).join("")
    : `<div class="notification-item"><span>All items are well stocked</span></div>`;
  document.getElementById("recentSales").innerHTML = state.sales.slice(-5).reverse().map(s =>
    `<tr><td>${escapeHtml(s.receipt)}</td><td>${escapeHtml(s.customerName)}</td><td>${money(s.total)}</td><td>${escapeHtml(s.payment)}</td></tr>`
  ).join("") || `<tr><td colspan="4">No sales yet</td></tr>`;
  document.getElementById("lowStockList").innerHTML = low.map(i =>
    `<div class="compact-item"><span>${escapeHtml(i.description)}</span><strong>${i.quantity} ${escapeHtml(i.unit)}</strong></div>`
  ).join("") || `<div class="compact-item"><span>All items are well stocked</span></div>`;
}

function renderPos() {
  document.getElementById("posReceipt").value = `R-${Date.now().toString().slice(-8)}`;
  document.getElementById("posCustomer").innerHTML = `<option value="">Walk-in customer</option>` +
    state.customers.map(c => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.account)})</option>`).join("");
  const container = document.getElementById("posCategorySections");
  container.innerHTML = state.categories.map(category => `
    <div class="pos-category-section" data-pos-category="${escapeHtml(category.id)}">
      <div class="section-title"><h3>${escapeHtml(category.name)}</h3><button type="button" class="btn secondary no-print add-pos-line" data-category="${escapeHtml(category.id)}" data-admin>+ Add Item</button></div>
      <div class="table-wrap"><table><thead><tr><th>Image</th><th>Item Description</th><th>Quantity</th><th>Unit</th><th>Price</th><th>Amount</th><th class="no-print"></th></tr></thead><tbody id="posLines-${escapeHtml(category.id)}"></tbody></table></div>
    </div>
  `).join("");
  state.categories.forEach(category => {
    const tbody = document.getElementById(`posLines-${category.id}`);
    if (tbody && !tbody.children.length) addPosLine(category.id);
  });
  updatePosTotal();
}

function itemOptions(categoryId, selected = "") {
  return `<option value="">Select item</option>` + state.items.filter(i => i.categoryId === categoryId).map(i =>
    `<option value="${i.id}" ${i.id === selected ? "selected" : ""}>${escapeHtml(i.description)} (${i.quantity} ${escapeHtml(i.unit)})</option>`
  ).join("");
}

function addPosLine(categoryId) {
  const tr = document.createElement("tr");
  tr.innerHTML = `<td><div class="pos-product-placeholder">No image</div></td>
    <td><select class="pos-item">${itemOptions(categoryId)}</select></td>
    <td><input class="pos-qty" type="number" min="0.01" step="0.01" value="1"></td>
    <td><input class="pos-unit" readonly></td>
    <td><input class="pos-price" type="number" min="0" step="0.01" readonly></td>
    <td class="pos-amount">?0.00</td>
    <td class="no-print"><button type="button" class="btn danger remove-line">Remove</button></td>`;
  document.getElementById(`posLines-${categoryId}`).appendChild(tr);
  tr.querySelector(".pos-item").addEventListener("change", () => updatePosLine(tr));
  tr.querySelector(".pos-qty").addEventListener("input", () => updatePosLine(tr));
  tr.querySelector(".remove-line").addEventListener("click", () => { tr.remove(); updatePosTotal(); });
}

function updatePosLine(tr) {
  const item = state.items.find(i => i.id === tr.querySelector(".pos-item").value);
  const qty = Number(tr.querySelector(".pos-qty").value) || 0;
  tr.querySelector(".pos-unit").value = item?.unit || "";
  tr.querySelector(".pos-price").value = item?.price || 0;
  tr.querySelector("td:first-child").innerHTML = item?.image
    ? `<img class="pos-product-image" src="${item.image}" alt="${escapeHtml(item.description)}">`
    : `<div class="pos-product-placeholder">No image</div>`;
  tr.querySelector(".pos-amount").textContent = money(item ? item.price * qty : 0);
  updatePosTotal();
}

function updatePosTotal() {
  let total = 0;
  document.querySelectorAll(".pos-category-section tbody tr").forEach(tr => {
    const item = state.items.find(i => i.id === tr.querySelector(".pos-item").value);
    total += item ? item.price * (Number(tr.querySelector(".pos-qty").value) || 0) : 0;
  });
  const tax = Number(document.getElementById("posTax").value) || 0;
  const discount = Number(document.getElementById("posDiscount").value) || 0;
  document.getElementById("posSubtotal").textContent = money(total);
  document.getElementById("posTotal").textContent = money(Math.max(0, total + tax - discount));
}

function renderInventory() {
  const categoryOptions = state.categories.map(c =>
    `<option value="${c.id}">${escapeHtml(c.name)}</option>`
  ).join("");
  document.getElementById("itemCategory").innerHTML = `<option value="">Select category</option>${categoryOptions}`;
  document.getElementById("inventoryTable").innerHTML = state.items.map(i => {
    const low = i.quantity <= i.reorder;
    const category = state.categories.find(c => c.id === i.categoryId);
    const image = i.image ? `<img class="pos-product-image" src="${i.image}" alt="${escapeHtml(i.description)}">` : `<div class="pos-product-placeholder">No image</div>`;
    return `<tr><td>${image}</td><td>${escapeHtml(i.description)}</td><td>${escapeHtml(category?.name || "Uncategorized")}</td><td>${i.quantity}</td><td>${escapeHtml(i.unit)}</td><td>${money(i.price)}</td><td>${money(i.quantity * i.price)}</td><td><span class="status ${low ? "low" : "good"}">${low ? "Low stock" : "In stock"}</span></td><td class="no-print"><button class="icon-btn delete delete-item" data-id="${i.id}" data-admin aria-label="Delete ${escapeHtml(i.description)}" title="Delete">${deleteIcon()}</button></td></tr>`;
  }).join("") || `<tr><td colspan="9">No inventory items</td></tr>`;
  renderCategories();
}

function renderCategories() {
  document.getElementById("categoryTable").innerHTML = state.categories.map(c => {
    const itemCount = state.items.filter(i => i.categoryId === c.id).length;
    const categoryName = escapeHtml(c.name || "Uncategorized");
    return `<tr>
      <td><span class="category-name">${categoryName}</span></td>
      <td><span class="category-count">${itemCount} ${itemCount === 1 ? "item" : "items"}</span></td>
      <td class="no-print"><div class="action-buttons">
        <button class="icon-btn edit edit-category" data-id="${c.id}" data-admin aria-label="Edit ${categoryName}" title="Edit">${editIcon()}</button>
        <button class="icon-btn delete delete-category" data-id="${c.id}" data-admin aria-label="Delete ${categoryName}" title="Delete">${deleteIcon()}</button>
      </div></td>
    </tr>`;
  }).join("") || `<tr><td colspan="3" class="empty-table-message">No categories</td></tr>`;
}

function renderCustomers() {
  document.getElementById("customerAccounts").innerHTML = state.customers.map(c => {
    const itemRows = c.items.map(i =>
      `<tr><td>${escapeHtml(i.description)}</td><td>${i.quantity}</td><td>${escapeHtml(i.unit)}</td><td>${money(i.subtotal)}</td><td>${i.interestRate}%</td><td>${money(i.total)}</td></tr>`
    ).join("");
    const nestedTable = c.items.length
      ? `<table class="nested-items"><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Subtotal</th><th>Interest</th><th>Total</th></tr></thead><tbody>${itemRows}</tbody></table>`
      : "No items";
    const documents = [
      ["Driver's License", c.documents?.driversLicense],
      ["Land Title", c.documents?.landTitle],
      ["National ID", c.documents?.nationalId]
    ];
    const documentHtml = documents.some(([, image]) => image)
      ? `<div class="customer-documents">${documents.map(([label, image]) =>
          image ? `<div class="customer-document"><span>${label}</span><img src="${image}" alt="${label} for ${escapeHtml(c.name)}"></div>` : ""
        ).join("")}</div>`
      : "";
    const paid = c.repayments.reduce((sum, payment) => sum + payment.amount, 0);
    const pending = Math.max(0, c.borrowed - paid);
    const repaymentRows = c.repayments.map(payment =>
      `<tr><td>${escapeHtml(payment.date)}</td><td>${money(payment.amount)}</td><td>${escapeHtml(payment.method)}</td><td>${escapeHtml(payment.specific)}</td></tr>`
    ).join("");
    const repaymentTable = c.repayments.length
      ? `<table class="nested-items"><thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Specific / Reference</th></tr></thead><tbody>${repaymentRows}</tbody></table>`
      : "No repayments";
    return `<article class="customer-account" data-customer-id="${c.id}">
      <header class="customer-account-header">
        <div><h3>${escapeHtml(c.name)}</h3><small>Account No. ${escapeHtml(c.account)}</small></div>
        <div class="customer-account-actions no-print">
          <button class="icon-btn print print-customer-account" data-id="${c.id}" aria-label="Print ${escapeHtml(c.name)} account" title="Print account">${printIcon()}</button>
          <button class="icon-btn edit edit-customer" data-id="${c.id}" data-admin aria-label="Edit ${escapeHtml(c.name)}" title="Edit">${editIcon()}</button>
          <button class="icon-btn delete delete-customer" data-id="${c.id}" data-admin aria-label="Delete ${escapeHtml(c.name)}" title="Delete">${deleteIcon()}</button>
        </div>
      </header>
      <div class="customer-account-details">
        <div class="customer-detail"><span>Address</span><strong>${escapeHtml(c.address || "-")}</strong></div>
        <div class="customer-detail"><span>Phone</span><strong>${escapeHtml(c.phone || "-")}</strong></div>
        <div class="customer-detail"><span>Email</span><strong>${escapeHtml(c.email || "-")}</strong></div>
        <div class="customer-detail"><span>Cash Borrowed</span><strong>${money(c.borrowed)}</strong></div>
        <div class="customer-detail"><span>Credited Date</span><strong>${escapeHtml(c.creditedDate || "-")}</strong></div>
        <div class="customer-detail"><span>Total Paid</span><strong class="balance-paid">${money(paid)}</strong></div>
        <div class="customer-detail"><span>Pending Balance</span><strong class="${pending > 0 ? "balance-pending" : "balance-cleared"}">${money(pending)}</strong></div>
      </div>
      <div class="customer-account-items"><h4>Borrowed Items</h4>${nestedTable}</div>
      <div class="repayment-history"><h4>Repayment History</h4>${repaymentTable}</div>
      ${documentHtml}
      <div class="signature-section"><div class="signature-line"></div><div class="signature-name">${escapeHtml(c.signature || "Customer Signature")}</div></div>
    </article>`;
  }).join("") || `<div class="customer-account"><div class="customer-account-header"><h3>No customer accounts</h3></div></div>`;
  applySearch(document.getElementById("globalSearch").value);
}

function openCustomerForm(customer = null) {
  const form = document.getElementById("customerForm");
  form.reset();
  document.getElementById("customerItemLines").innerHTML = "";
  customerDocumentData = {};
  document.getElementById("customerDocumentPreviews").innerHTML = "";
  editingCustomerId = customer?.id || null;
  document.getElementById("customerSubmit").textContent = customer ? "Update Customer" : "Save Customer";
  if (customer) {
    document.getElementById("customerName").value = customer.name;
    document.getElementById("customerAccount").value = customer.account;
    document.getElementById("customerAddress").value = customer.address || "";
    document.getElementById("customerPhone").value = customer.phone || "";
    document.getElementById("customerEmail").value = customer.email || "";
    document.getElementById("customerBorrowed").value = customer.borrowed;
    document.getElementById("customerCreditedDate").value = customer.creditedDate || "";
    document.getElementById("customerSignature").value = customer.signature || "";
    customerDocumentData = { ...(customer.documents || {}) };
    renderCustomerDocumentPreviews();
    customer.items.forEach(item => addCustomerItem(item));
  }
  if (!document.getElementById("customerItemLines").children.length) addCustomerItem();
  form.classList.remove("hidden");
  form.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function closeCustomerForm() {
  document.getElementById("customerForm").reset();
  document.getElementById("customerItemLines").innerHTML = "";
  document.getElementById("customerForm").classList.add("hidden");
  customerDocumentData = {};
  document.getElementById("customerDocumentPreviews").innerHTML = "";
  editingCustomerId = null;
}

function openRepaymentForm(customerId = "") {
  const form = document.getElementById("repaymentForm");
  form.reset();
  document.getElementById("repaymentCustomer").innerHTML = `<option value="">Select customer</option>` +
    state.customers.map(c => `<option value="${c.id}" ${c.id === customerId ? "selected" : ""}>${escapeHtml(c.name)} (${escapeHtml(c.account)})</option>`).join("");
  document.getElementById("repaymentDate").value = new Date().toISOString().slice(0, 10);
  form.classList.remove("hidden");
  form.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderCustomerDocumentPreviews() {
  const labels = { driversLicense: "Driver's License", landTitle: "Land Title", nationalId: "National ID" };
  document.getElementById("customerDocumentPreviews").innerHTML = Object.entries(customerDocumentData).map(([key, image]) =>
    `<div class="document-preview"><span>${labels[key]}</span><img src="${image}" alt="${labels[key]} preview"></div>`
  ).join("");
}

async function readImageFile(input, documentKey) {
  const file = input.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("Please select an image file");
    input.value = "";
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showToast("Image must be 2 MB or smaller");
    input.value = "";
    return;
  }
  try {
    const reader = new FileReader();
    const dataUrl = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    customerDocumentData[documentKey] = dataUrl;
    renderCustomerDocumentPreviews();
  } catch {
    showToast("Unable to read that image");
    input.value = "";
  }
}

function addCustomerItem(item = null) {
  const tr = document.createElement("tr");
  tr.innerHTML = `<td><input class="customer-item-description" placeholder="Item description" value="${escapeHtml(item?.description || "")}" required></td>
    <td><input class="customer-item-qty" type="number" min="0.01" step="0.01" value="${item?.quantity || 1}" required></td>
    <td><select class="customer-item-unit" required><option value="">Unit</option><option>Sack</option><option>Kilograms</option><option>Box</option><option>Pieces</option></select></td>
    <td><input class="customer-item-subtotal" type="number" min="0" step="0.01" value="${item?.subtotal || 0}" required></td>
    <td><input class="customer-item-interest" type="number" min="0" step="0.01" value="${item?.interestRate || 0}" required></td>
    <td><input class="customer-item-total" readonly value="${money(item?.total || 0)}"></td>
    <td><button type="button" class="icon-btn delete remove-customer-item" aria-label="Remove item" title="Remove">${deleteIcon()}</button></td>`;
  const unit = tr.querySelector(".customer-item-unit");
  if (item?.unit) unit.value = item.unit;
  document.getElementById("customerItemLines").appendChild(tr);
  ["input"].forEach(event => {
    tr.querySelector(".customer-item-subtotal").addEventListener(event, () => updateCustomerItem(tr));
    tr.querySelector(".customer-item-interest").addEventListener(event, () => updateCustomerItem(tr));
  });
  tr.querySelector(".remove-customer-item").addEventListener("click", () => tr.remove());
  updateCustomerItem(tr);
}

function updateCustomerItem(tr) {
  const subtotal = Number(tr.querySelector(".customer-item-subtotal").value) || 0;
  const interestRate = Number(tr.querySelector(".customer-item-interest").value) || 0;
  tr.querySelector(".customer-item-total").value = money(subtotal * (1 + interestRate / 100));
}

function editIcon() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25Zm17.71-10.04a1 1 0 0 0 0-1.42l-2.5-2.5a1 1 0 0 0-1.42 0l-1.96 1.96 3.75 3.75 2.13-1.79Z"/></svg>`;
}

function deleteIcon() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12ZM8 9h8v10H8V9Zm7.5-5-1-1h-5l-1 1H5v2h14V4h-3.5Z"/></svg>`;
}

function printIcon() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V2h12v7h2a3 3 0 0 1 3 3v6h-5v4H6v-4H1v-6a3 3 0 0 1 3-3h2Zm2-5v5h8V4H8Zm8 12H8v4h8v-4Zm3-5H5a1 1 0 0 0-1 1v4h2v-2h12v2h2v-4a1 1 0 0 0-1-1Z"/></svg>`;
}

function renderJournal(from = "", to = "") {
  let entries = state.journal;
  if (from) entries = entries.filter(e => e.date >= from);
  if (to) entries = entries.filter(e => e.date <= to);
  document.getElementById("journalTable").innerHTML = entries.map(e =>
    `<tr><td class="no-print" data-admin><input class="report-select-checkbox journal-row-select" type="checkbox" data-id="${escapeHtml(e.id)}" ${selectedJournalIds.has(e.id) ? "checked" : ""} aria-label="Select journal entry ${escapeHtml(e.reference)}"></td><td>${escapeHtml(e.date)}</td><td>${escapeHtml(e.reference)}</td><td>${escapeHtml(e.account)}</td><td>${escapeHtml(e.description)}</td><td>${money(e.debit)}</td><td>${money(e.credit)}</td><td class="no-print" data-admin><div class="report-row-actions"><button class="icon-btn edit edit-journal" data-id="${escapeHtml(e.id)}" aria-label="Edit journal entry ${escapeHtml(e.reference)}" title="Edit">${editIcon()}</button><button class="icon-btn delete delete-journal" data-id="${escapeHtml(e.id)}" aria-label="Delete journal entry ${escapeHtml(e.reference)}" title="Delete">${deleteIcon()}</button></div></td></tr>`
  ).join("") || `<tr><td colspan="8">No journal entries</td></tr>`;
  syncJournalSelection(entries);
}

function editJournalEntry(id) {
  const entry = state.journal.find(item => item.id === id);
  if (!entry) return;
  const date = window.prompt("Edit journal date", entry.date);
  if (date === null) return;
  const reference = window.prompt("Edit journal reference", entry.reference);
  if (reference === null) return;
  const account = window.prompt("Edit account", entry.account);
  if (account === null) return;
  const description = window.prompt("Edit description", entry.description);
  if (description === null) return;
  const debit = window.prompt("Edit debit amount", String(entry.debit));
  if (debit === null) return;
  const credit = window.prompt("Edit credit amount", String(entry.credit));
  if (credit === null) return;
  const debitValue = Number(debit);
  const creditValue = Number(credit);
  if (!date.trim() || !account.trim() || !Number.isFinite(debitValue) || !Number.isFinite(creditValue) || debitValue < 0 || creditValue < 0) {
    showToast("Enter a valid journal date, account, and non-negative amounts");
    return;
  }
  Object.assign(entry, {
    date: date.trim(),
    reference: reference.trim(),
    account: account.trim(),
    description: description.trim(),
    debit: debitValue,
    credit: creditValue
  });
  saveState();
  renderJournal(document.getElementById("journalFrom").value, document.getElementById("journalTo").value);
  renderFinancial();
  showToast("Journal entry updated");
}

function deleteJournalEntries(ids) {
  if (!ids.length) return;
  if (!window.confirm(`Delete ${ids.length} journal ${ids.length === 1 ? "entry" : "entries"}?`)) return;
  state.journal = state.journal.filter(entry => !ids.includes(entry.id));
  ids.forEach(id => selectedJournalIds.delete(id));
  saveState();
  renderJournal(document.getElementById("journalFrom").value, document.getElementById("journalTo").value);
  renderFinancial();
  showToast("Journal entry deleted");
}

function renderFinancial() {
  const sales = state.sales.reduce((sum, s) => sum + s.total, 0);
  const cogs = state.sales.reduce((sum, s) => sum + s.lines.reduce((lineSum, l) => lineSum + l.cost * l.quantity, 0), 0);
  const receivable = state.customers.reduce((sum, c) =>
    sum + Math.max(0, c.borrowed - c.repayments.reduce((paid, p) => paid + p.amount, 0)), 0);
  document.getElementById("finSales").textContent = money(sales);
  document.getElementById("finCogs").textContent = money(cogs);
  document.getElementById("finProfit").textContent = money(sales - cogs);
  document.getElementById("finReceivable").textContent = money(receivable);
  const accounts = {};
  state.journal.forEach(e => {
    accounts[e.account] ||= { debit: 0, credit: 0 };
    accounts[e.account].debit += e.debit;
    accounts[e.account].credit += e.credit;
  });
  const accountRows = Object.entries(accounts);
  document.getElementById("financialTable").innerHTML = accountRows.map(([name, a]) =>
    `<tr><td class="no-print" data-admin><input class="report-select-checkbox financial-row-select" type="checkbox" data-account="${escapeHtml(name)}" ${selectedFinancialAccounts.has(name) ? "checked" : ""} aria-label="Select ${escapeHtml(name)} account"></td><td>${escapeHtml(name)}</td><td>${money(a.debit)}</td><td>${money(a.credit)}</td><td>${money(a.debit - a.credit)}</td><td class="no-print" data-admin><div class="report-row-actions"><button class="icon-btn edit edit-financial-account" data-account="${escapeHtml(name)}" aria-label="Edit ${escapeHtml(name)} account" title="Edit">${editIcon()}</button><button class="icon-btn delete delete-financial-account" data-account="${escapeHtml(name)}" aria-label="Delete ${escapeHtml(name)} account" title="Delete">${deleteIcon()}</button></div></td></tr>`
  ).join("") || `<tr><td colspan="6">No account data</td></tr>`;
  syncFinancialSelection(accountRows.map(([name]) => name));
}

function editFinancialAccount(account) {
  const newAccount = window.prompt("Edit account name", account);
  if (newAccount === null) return;
  const normalizedAccount = newAccount.trim();
  if (!normalizedAccount) {
    showToast("Account name is required");
    return;
  }
  if (normalizedAccount !== account && state.journal.some(entry => entry.account === normalizedAccount)) {
    showToast("That account already exists");
    return;
  }
  state.journal.forEach(entry => {
    if (entry.account === account) entry.account = normalizedAccount;
  });
  selectedFinancialAccounts.delete(account);
  if (normalizedAccount !== account) selectedFinancialAccounts.add(normalizedAccount);
  saveState();
  renderJournal(document.getElementById("journalFrom").value, document.getElementById("journalTo").value);
  renderFinancial();
  showToast("Account updated");
}

function deleteFinancialAccounts(accounts) {
  if (!accounts.length) return;
  if (!window.confirm(`Delete ${accounts.length} account${accounts.length === 1 ? "" : "s"} and all related journal entries?`)) return;
  state.journal = state.journal.filter(entry => !accounts.includes(entry.account));
  accounts.forEach(account => selectedFinancialAccounts.delete(account));
  saveState();
  renderJournal(document.getElementById("journalFrom").value, document.getElementById("journalTo").value);
  renderFinancial();
  showToast("Account deleted");
}

function syncJournalSelection(entries) {
  const visibleIds = entries.map(entry => entry.id);
  const selectedVisible = visibleIds.filter(id => selectedJournalIds.has(id)).length;
  const selectAll = document.getElementById("journalSelectAll");
  selectAll.checked = visibleIds.length > 0 && selectedVisible === visibleIds.length;
  selectAll.indeterminate = selectedVisible > 0 && selectedVisible < visibleIds.length;
  document.getElementById("journalDeleteSelected").disabled = selectedJournalIds.size === 0;
}

function syncFinancialSelection(accountNames) {
  const selectedVisible = accountNames.filter(name => selectedFinancialAccounts.has(name)).length;
  const selectAll = document.getElementById("financialSelectAll");
  selectAll.checked = accountNames.length > 0 && selectedVisible === accountNames.length;
  selectAll.indeterminate = selectedVisible > 0 && selectedVisible < accountNames.length;
  document.getElementById("financialDeleteSelected").disabled = selectedFinancialAccounts.size === 0;
}

function completeSale(event) {
  event.preventDefault();
  const rows = [...document.querySelectorAll(".pos-category-section tbody tr")];
  const lines = [];
  for (const tr of rows) {
    const itemId = tr.querySelector(".pos-item").value;
    if (!itemId) continue;
    const item = state.items.find(i => i.id === itemId);
    const quantity = Number(tr.querySelector(".pos-qty").value);
    if (!item || quantity <= 0) { showToast("Select an item and enter a valid quantity"); return; }
    if (quantity > item.quantity) { showToast(`Only ${item.quantity} ${item.unit} of ${item.description} available`); return; }
    lines.push({ itemId: item.id, description: item.description, quantity, unit: item.unit, price: item.price, cost: item.price * .7 });
  }
  if (!lines.length) { showToast("Add at least one item"); return; }
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const tax = Number(document.getElementById("posTax").value) || 0;
  const discount = Number(document.getElementById("posDiscount").value) || 0;
  const total = Math.max(0, subtotal + tax - discount);
  const customerId = document.getElementById("posCustomer").value;
  const customer = state.customers.find(c => c.id === customerId);
  const payment = document.getElementById("posPayment").value;
  const receipt = document.getElementById("posReceipt").value;
  const date = new Date().toISOString().slice(0, 10);
  const sale = { receipt, date, customerId: customerId || "", customerName: customer?.name || "Walk-in", payment, subtotal, tax, discount, total, lines };
  state.sales.push(sale);
  lines.forEach(l => {
    const item = state.items.find(i => i.id === l.itemId);
    item.quantity -= l.quantity;
  });
  if (payment === "Cash Borrowed" && customer) {
    customer.borrowed += total;
    if (!customer.creditedDate) customer.creditedDate = date;
    if (!Array.isArray(customer.repayments)) customer.repayments = [];
  }
  const debitAccount = payment === "Cash Borrowed" ? "Accounts Receivable" : "Cash";
  state.journal.push(
    { id: uid("J"), date, reference: receipt, account: debitAccount, description: `Sale to ${sale.customerName}`, debit: total, credit: 0 },
    { id: uid("J"), date, reference: receipt, account: "Sales Revenue", description: `Sale ${receipt}`, debit: 0, credit: total }
  );
  saveState();
  state.categories.forEach(category => {
    const tbody = document.getElementById(`posLines-${category.id}`);
    if (!tbody) return;
    tbody.innerHTML = "";
    addPosLine(category.id);
  });
  document.getElementById("posTax").value = "0";
  document.getElementById("posDiscount").value = "0";
  showReceipt(sale);
  renderPos();
  showToast("Sale completed");
}

function showReceipt(sale) {
  const preview = document.getElementById("receiptPreview");
  document.getElementById("receiptNumber").textContent = sale.receipt;
  document.getElementById("receiptDate").textContent = sale.date;
  document.getElementById("receiptCustomer").textContent = `Customer: ${sale.customerName}`;
  document.getElementById("receiptLines").innerHTML = sale.lines.map(line =>
    `<tr><td>${escapeHtml(line.description)}</td><td>${line.quantity} ${escapeHtml(line.unit)}</td><td>${money(line.price * line.quantity)}</td></tr>`
  ).join("");
  document.getElementById("receiptSubtotal").textContent = money(sale.subtotal);
  document.getElementById("receiptTax").textContent = money(sale.tax);
  document.getElementById("receiptDiscount").textContent = money(sale.discount);
  document.getElementById("receiptTotal").textContent = money(sale.total);
  preview.classList.remove("hidden");
  preview.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function printReceipt() {
  const preview = document.getElementById("receiptPreview");
  if (preview.classList.contains("hidden")) {
    showToast("Complete a sale to create a receipt");
    return;
  }
  document.querySelectorAll(".view").forEach(v => v.classList.remove("print-active"));
  document.getElementById("pos").classList.add("print-active");
  document.body.classList.add("receipt-print");
  preview.classList.add("print-receipt-active");
  window.print();
  setTimeout(cleanupPrintState, 500);
}

function printView(viewId) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("print-active"));
  document.getElementById(viewId).classList.add("print-active");
  window.print();
  setTimeout(cleanupPrintState, 500);
}

function cleanupPrintState() {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("print-active"));
  document.querySelectorAll(".customer-account").forEach(account => account.classList.remove("account-print-active"));
  document.getElementById("receiptPreview").classList.remove("print-receipt-active");
  document.body.classList.remove("individual-account-print", "receipt-print");
}

function printCustomerAccount(customerId) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("print-active"));
  document.querySelectorAll(".customer-account").forEach(account => account.classList.remove("account-print-active"));
  const account = document.querySelector(`.customer-account[data-customer-id="${customerId}"]`);
  if (!account) return;
  document.getElementById("customers").classList.add("print-active");
  account.classList.add("account-print-active");
  document.body.classList.add("individual-account-print");
  window.print();
  setTimeout(() => {
    cleanupPrintState();
  }, 500);
}

window.addEventListener("afterprint", cleanupPrintState);

function loadUsers() {
  try {
    const users = JSON.parse(localStorage.getItem(USERS_KEY));
    if (Array.isArray(users)) {
      return users.map(user => ({
        ...user,
        status: user.status || (user.role === "admin" ? "accepted" : "accepted")
      }));
    }
  } catch (error) {
    console.error("Unable to load saved user accounts.", error);
  }
  return [];
}

function saveUsers(users) {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch (error) {
    console.error("Unable to save user accounts.", error);
    showToast("Unable to save account changes. Browser storage may be full.");
    throw error;
  }
}

function setAuthMessage(message, tone = "error") {
  const authError = document.getElementById("authError");
  authError.textContent = message;
  authError.className = `auth-error ${tone}`;
}

async function hashPassword(password) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure password hashing is unavailable in this browser.");
  }
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function getSupabaseProfile(userId) {
  const { data, error } = await supabase
    .from("app_users")
    .select("username,name,role,status,email")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function authenticateSupabaseSession(session) {
  const profile = await getSupabaseProfile(session.user.id);
  if (!profile) {
    await supabase.auth.signOut();
    setAuthMessage("No member profile was found for this account.");
    return;
  }
  if (profile.status !== "accepted") {
    await supabase.auth.signOut();
    setAuthMessage(
      profile.status === "suspended"
        ? "This member account is suspended. Contact your administrator for assistance."
        : "Your member application is under review. Contact your administrator for approval updates.",
      profile.status === "pending" ? "pending" : "error"
    );
    return;
  }
  setAuthenticatedUser({ name: profile.name, username: profile.username, role: profile.role });
}

async function initializeAuth() {
  if (!supabase) {
    try {
      currentUser = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    } catch {
      currentUser = null;
    }
    if (currentUser) setAuthenticatedUser(currentUser);
    else document.getElementById("authScreen").classList.remove("hidden");
    return;
  }

  const recoveryLink = window.location.hash.includes("type=recovery");
  if (recoveryLink) {
    showAuthForm("reset");
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session && !recoveryLink) {
      await authenticateSupabaseSession(data.session);
    } else if (!recoveryLink) {
      document.getElementById("authScreen").classList.remove("hidden");
    }
  } catch (error) {
    document.getElementById("authScreen").classList.remove("hidden");
    setAuthMessage(error.message || "Unable to connect to Supabase.");
  }

  supabase.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") showAuthForm("reset");
  });
}

function setAuthenticatedUser(user) {
  currentUser = user;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
  document.getElementById("authScreen").classList.add("hidden");
  document.body.classList.toggle("member", user.role === "member");
  document.body.classList.toggle("admin", user.role === "admin");
  document.getElementById("currentUserName").textContent = user.name;
  document.getElementById("currentUserRole").textContent = user.role;
  navigate(activeView);
}

async function renderMembers() {
  let members = [];
  if (supabase) {
    const { data, error } = await supabase
      .from("app_users")
      .select("username,name,status,role")
      .eq("role", "member")
      .order("username");
    if (error) {
      showToast(error.message || "Unable to load member applications");
      return;
    }
    members = data || [];
  } else {
    members = loadUsers().filter(user => user.role === "member");
  }
  document.getElementById("memberTable").innerHTML = members.map(user => `
    <tr>
      <td>${escapeHtml(user.name)}</td>
      <td>${escapeHtml(user.username)}</td>
      <td><span class="member-status ${escapeHtml(user.status)}">${escapeHtml(user.status)}</span></td>
      <td>
        <div class="member-actions">
          <button class="icon-btn edit edit-member" data-username="${escapeHtml(user.username)}" aria-label="Edit ${escapeHtml(user.name)}" title="Edit">${editIcon()}</button>
          <button class="member-action accept set-member-status" data-username="${escapeHtml(user.username)}" data-status="accepted">Accept</button>
          <button class="member-action pending set-member-status" data-username="${escapeHtml(user.username)}" data-status="pending">Pending</button>
          <button class="member-action suspend set-member-status" data-username="${escapeHtml(user.username)}" data-status="suspended">Suspend</button>
          <button class="icon-btn delete delete-member" data-username="${escapeHtml(user.username)}" aria-label="Delete ${escapeHtml(user.name)} application" title="Delete application">${deleteIcon()}</button>
        </div>
      </td>
    </tr>
  `).join("") || `<tr><td colspan="4">No member applications</td></tr>`;
}

async function openMemberEdit(username) {
  let user;
  if (supabase) {
    const { data, error } = await supabase
      .from("app_users")
      .select("username,name,status,role")
      .eq("username", username)
      .eq("role", "member")
      .maybeSingle();
    if (error) {
      showToast(error.message || "Unable to load member details");
      return;
    }
    user = data;
  } else {
    user = loadUsers().find(item => item.username === username && item.role === "member");
  }
  if (!user) return;
  editingMemberUsername = username;
  document.getElementById("memberEditName").value = user.name;
  document.getElementById("memberEditUsername").value = user.username;
  document.getElementById("memberEditPassword").value = "";
  document.getElementById("memberEditPassword").disabled = Boolean(supabase);
  document.getElementById("memberEditForm").classList.remove("hidden");
}

function closeMemberEdit() {
  editingMemberUsername = null;
  document.getElementById("memberEditForm").reset();
  document.getElementById("memberEditForm").classList.add("hidden");
}

function showAuthForm(formName) {
  document.getElementById("loginForm").classList.toggle("hidden", formName !== "login");
  document.getElementById("signupForm").classList.toggle("hidden", formName !== "signup");
  document.getElementById("recoveryForm").classList.toggle("hidden", formName !== "recovery");
  document.getElementById("resetPasswordForm").classList.toggle("hidden", formName !== "reset");
  document.querySelector(".auth-tabs").classList.toggle("hidden", formName === "recovery" || formName === "reset");
  document.getElementById("authScreen").classList.remove("hidden");
  setAuthMessage("");
}

function showAuthTab(tabName) {
  document.querySelectorAll(".auth-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.authTab === tabName));
  showAuthForm(tabName);
}

function applyTheme() {
  const dark = localStorage.getItem(THEME_KEY) === "dark";
  document.body.classList.toggle("dark", dark);
  document.getElementById("darkModeToggle").setAttribute("aria-pressed", String(dark));
}

document.querySelectorAll(".nav-btn").forEach(btn => btn.addEventListener("click", () => navigate(btn.dataset.view)));
document.getElementById("settingButton").addEventListener("click", () => navigate("codebackup"));
document.querySelectorAll(".auth-tab").forEach(tab => tab.addEventListener("click", () => showAuthTab(tab.dataset.authTab)));
document.getElementById("globalSearch").addEventListener("input", e => applySearch(e.target.value));
document.getElementById("exportCode").addEventListener("click", async () => {
  const status = document.getElementById("codeBackupStatus");
  status.textContent = "Exporting files and records...";
  try {
    const response = await fetch("/api/export");
    const backup = await response.json();
    if (!response.ok) throw new Error(backup.error || "Export failed.");
    backup.format = "himaya-all-files-records";
    backup.version = 2;
    backup.records = {
      localStorage: Object.fromEntries(Object.keys(localStorage).map(key => [key, localStorage.getItem(key)])),
      sessionStorage: Object.fromEntries(Object.keys(sessionStorage).map(key => [key, sessionStorage.getItem(key)]))
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `himaya-files-records-${new Date().toISOString().slice(0, 10)}.json`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = "All files and records exported.";
  } catch (error) {
    status.textContent = error.message || "Unable to export files and records.";
  }
});
document.getElementById("importCodeFile").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  const status = document.getElementById("codeBackupStatus");
  if (!file) return;
  status.textContent = "Importing files and records...";
  try {
    const backupText = await file.text();
    const backup = JSON.parse(backupText);
    if (!backup.files || typeof backup.files !== "object") {
      throw new Error("Invalid backup file.");
    }
    const response = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(backup)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Import failed.");
    if (backup.records?.localStorage) {
      for (const [key, value] of Object.entries(backup.records.localStorage)) {
        if (typeof value === "string") localStorage.setItem(key, value);
      }
    }
    if (backup.records?.sessionStorage) {
      for (const [key, value] of Object.entries(backup.records.sessionStorage)) {
        if (typeof value === "string") sessionStorage.setItem(key, value);
      }
    }
    status.textContent = result.message;
  } catch (error) {
    status.textContent = error.message || "Unable to import files and records.";
  } finally {
    e.target.value = "";
  }
});
document.getElementById("darkModeToggle").addEventListener("click", () => {
  const dark = !document.body.classList.contains("dark");
  document.body.classList.toggle("dark", dark);
  localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
});
document.getElementById("logoutButton").addEventListener("click", async () => {
  if (supabase) {
    const { error } = await supabase.auth.signOut();
    if (error) {
      showToast(error.message || "Unable to log out.");
      return;
    }
  }
  sessionStorage.removeItem(SESSION_KEY);
  currentUser = null;
  document.body.classList.remove("member", "admin");
  document.getElementById("authScreen").classList.remove("hidden");
  showAuthTab("login");
});

document.getElementById("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const submitButton = document.getElementById("loginSubmit");
  submitButton.disabled = true;
  submitButton.textContent = "Logging in...";
  e.target.setAttribute("aria-busy", "true");
  const role = document.getElementById("loginRole").value;
  const email = document.getElementById("loginUsername").value.trim().toLowerCase();
  try {
    if (supabase) {
      const password = document.getElementById("loginPassword").value;
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthMessage("Invalid email, password, or account type.");
        return;
      }
      const profile = await getSupabaseProfile(data.user.id);
      if (!profile || profile.role !== role) {
        await supabase.auth.signOut();
        setAuthMessage("Invalid email, password, or account type.");
        return;
      }
      if (profile.status !== "accepted") {
        await supabase.auth.signOut();
        setAuthMessage(
          profile.status === "suspended"
            ? "This member account is suspended. Contact your administrator for assistance."
            : "Your member application is under review. Contact your administrator for approval updates.",
          profile.status === "pending" ? "pending" : "error"
        );
        return;
      }
      setAuthenticatedUser({ name: profile.name, username: profile.username, role: profile.role });
      e.target.reset();
    } else {
      const passwordHash = await hashPassword(document.getElementById("loginPassword").value);
      const user = loadUsers().find(u => u.username === email && u.role === role && u.passwordHash === passwordHash);
      if (!user) {
        setAuthMessage("Invalid username, password, or account type.");
        return;
      }
      if (user.role === "member" && user.status !== "accepted") {
        if (user.status === "suspended") {
          setAuthMessage("This member account is suspended. Contact your administrator for assistance.");
        } else {
          setAuthMessage(
            "Your member application is under review. Contact your administrator for approval updates.",
            "pending"
          );
        }
        return;
      }
      setAuthenticatedUser({ name: user.name, username: user.username, role: user.role });
      e.target.reset();
    }
  } catch (error) {
    setAuthMessage(error.message || "Unable to log in.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Log In";
    e.target.removeAttribute("aria-busy");
  }
});

document.getElementById("toggleLoginPassword").addEventListener("click", e => {
  const passwordInput = document.getElementById("loginPassword");
  const showingPassword = passwordInput.type === "text";
  passwordInput.type = showingPassword ? "password" : "text";
  e.currentTarget.textContent = showingPassword ? "Show" : "Hide";
  e.currentTarget.setAttribute("aria-label", showingPassword ? "Show password" : "Hide password");
});

document.getElementById("forgotPasswordButton").addEventListener("click", () => showAuthForm("recovery"));
document.getElementById("backToLogin").addEventListener("click", () => showAuthTab("login"));

document.getElementById("recoveryForm").addEventListener("submit", async e => {
  e.preventDefault();
  const submitButton = document.getElementById("recoverySubmit");
  submitButton.disabled = true;
  submitButton.textContent = "Sending...";
  try {
    if (!supabase) {
      setAuthMessage(supabaseConfigError);
      return;
    }
    const email = document.getElementById("recoveryEmail").value.trim();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin
    });
    if (error) throw error;
    setAuthMessage("Recovery link sent. Check your email for the secure reset link.", "success");
  } catch (error) {
    setAuthMessage(error.message || "Unable to send the recovery link.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Send Recovery Link";
  }
});

document.getElementById("resetPasswordForm").addEventListener("submit", async e => {
  e.preventDefault();
  const password = document.getElementById("newPassword").value;
  const confirm = document.getElementById("confirmNewPassword").value;
  if (password !== confirm) {
    setAuthMessage("Passwords do not match.");
    return;
  }
  const submitButton = document.getElementById("resetPasswordSubmit");
  submitButton.disabled = true;
  submitButton.textContent = "Updating...";
  try {
    if (!supabase) {
      setAuthMessage(supabaseConfigError);
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    await supabase.auth.signOut();
    e.target.reset();
    showAuthTab("login");
    setAuthMessage("Password updated. You can now log in.", "success");
  } catch (error) {
    setAuthMessage(error.message || "Unable to update the password.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Update Password";
  }
});

document.getElementById("signupForm").addEventListener("submit", async e => {
  e.preventDefault();
  const name = document.getElementById("signupName").value.trim();
  const username = document.getElementById("signupUsername").value.trim().toLowerCase();
  const email = document.getElementById("signupEmail").value.trim().toLowerCase();
  const password = document.getElementById("signupPassword").value;
  const confirm = document.getElementById("signupConfirm").value;
  if (password !== confirm) {
    setAuthMessage("Passwords do not match.");
    return;
  }
  if (supabase) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name, username } }
    });
    if (error) {
      setAuthMessage(error.message || "Unable to submit the member application.");
      return;
    }
    if (data.session) await supabase.auth.signOut();
  } else {
    const users = loadUsers();
    if (users.some(u => u.username === username)) {
      setAuthMessage("That username is already registered.");
      return;
    }
    users.push({ username, name, role: "member", status: "pending", passwordHash: await hashPassword(password) });
    saveUsers(users);
  }
  e.target.reset();
  showAuthTab("login");
  setAuthMessage(
    supabase
      ? "Member application submitted. Check your email if confirmation is required."
      : "Member application submitted. Wait for admin approval.",
    "success"
  );
});

document.getElementById("memberTable").addEventListener("click", async e => {
  const editButton = e.target.closest(".edit-member");
  const statusButton = e.target.closest(".set-member-status");
  const deleteButton = e.target.closest(".delete-member");
  if (editButton) openMemberEdit(editButton.dataset.username);
  if (statusButton) {
    if (supabase) {
      const { error } = await supabase
        .from("app_users")
        .update({ status: statusButton.dataset.status })
        .eq("username", statusButton.dataset.username)
        .eq("role", "member");
      if (error) {
        showToast(error.message || "Unable to update member status");
        return;
      }
    } else {
      const users = loadUsers();
      const user = users.find(item => item.username === statusButton.dataset.username && item.role === "member");
      if (!user) return;
      user.status = statusButton.dataset.status;
      saveUsers(users);
    }
    renderMembers();
    showToast(`Member set to ${statusButton.dataset.status}`);
  }
  if (deleteButton && confirm("Delete this member application?")) {
    if (supabase) {
      const { error } = await supabase
        .from("app_users")
        .delete()
        .eq("username", deleteButton.dataset.username)
        .eq("role", "member");
      if (error) {
        showToast(error.message || "Unable to delete member application");
        return;
      }
    } else {
      const users = loadUsers().filter(item => item.username !== deleteButton.dataset.username || item.role !== "member");
      saveUsers(users);
    }
    renderMembers();
    showToast("Member application deleted");
  }
});

document.getElementById("cancelMemberEdit").addEventListener("click", closeMemberEdit);
document.getElementById("memberEditForm").addEventListener("submit", async e => {
  e.preventDefault();
  const newUsername = document.getElementById("memberEditUsername").value.trim().toLowerCase();
  const name = document.getElementById("memberEditName").value.trim();
  if (supabase) {
    const { error } = await supabase
      .from("app_users")
      .update({ name, username: newUsername })
      .eq("username", editingMemberUsername)
      .eq("role", "member");
    if (error) {
      showToast(error.message || "Unable to update member details");
      return;
    }
  } else {
    const users = loadUsers();
    const user = users.find(item => item.username === editingMemberUsername && item.role === "member");
    if (!user) return;
    if (users.some(item => item.username === newUsername && item.username !== editingMemberUsername)) {
      showToast("That username already exists");
      return;
    }
    user.name = name;
    user.username = newUsername;
    const password = document.getElementById("memberEditPassword").value;
    if (password) user.passwordHash = await hashPassword(password);
    saveUsers(users);
  }
  if (currentUser?.username === editingMemberUsername) {
    currentUser.name = name;
    currentUser.username = newUsername;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
    document.getElementById("currentUserName").textContent = name;
  }
  closeMemberEdit();
  renderMembers();
  showToast("Member details updated");
});
document.getElementById("posCategorySections").addEventListener("click", e => {
  const button = e.target.closest(".add-pos-line");
  if (button) addPosLine(button.dataset.category);
});
document.getElementById("posTax").addEventListener("input", updatePosTotal);
document.getElementById("posDiscount").addEventListener("input", updatePosTotal);
document.getElementById("printReceipt").addEventListener("click", printReceipt);
document.getElementById("posForm").addEventListener("submit", completeSale);
document.getElementById("showItemForm").addEventListener("click", () => document.getElementById("itemForm").classList.toggle("hidden"));
document.getElementById("showCategoryForm").addEventListener("click", () => {
  editingCategoryId = null;
  document.getElementById("categoryForm").reset();
  document.getElementById("categorySubmit").textContent = "Save Category";
  document.getElementById("categoryForm").classList.remove("hidden");
});
document.getElementById("cancelCategoryEdit").addEventListener("click", () => {
  editingCategoryId = null;
  document.getElementById("categoryForm").reset();
  document.getElementById("categoryForm").classList.add("hidden");
});
document.getElementById("lowStockNotification").addEventListener("click", () =>
  document.getElementById("lowStockDropdown").classList.toggle("hidden")
);
document.getElementById("showCustomerForm").addEventListener("click", () => openCustomerForm());
document.getElementById("showRepaymentForm").addEventListener("click", () => openRepaymentForm());
document.getElementById("closeRepaymentForm").addEventListener("click", () => document.getElementById("repaymentForm").classList.add("hidden"));
document.getElementById("addCustomerItem").addEventListener("click", () => addCustomerItem());
document.getElementById("cancelCustomerEdit").addEventListener("click", closeCustomerForm);
document.getElementById("customerSupportDocument").addEventListener("change", e => {
  const documentKey = document.getElementById("customerDocumentType").value;
  if (!documentKey) {
    showToast("Select a support document type first");
    e.target.value = "";
    return;
  }
  readImageFile(e.target, documentKey);
});

document.getElementById("categoryForm").addEventListener("submit", e => {
  e.preventDefault();
  const name = document.getElementById("categoryName").value.trim();
  if (!name) return;
  if (editingCategoryId && INITIAL_CATEGORIES.some(category => category.id === editingCategoryId)) {
    showToast("Built-in categories cannot be renamed");
    return;
  }
  if (state.categories.some(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== editingCategoryId)) {
    showToast("That category already exists");
    return;
  }
  if (editingCategoryId) {
    const category = state.categories.find(c => c.id === editingCategoryId);
    if (category) category.name = name;
  } else {
    state.categories.push({ id: uid("CAT"), name });
  }
  saveState();
  editingCategoryId = null;
  e.target.reset();
  e.target.classList.add("hidden");
  renderInventory();
  showToast("Category saved");
});

document.getElementById("itemForm").addEventListener("submit", e => {
  e.preventDefault();
  state.items.push({
    id: uid("I"), description: document.getElementById("itemDescription").value.trim(),
    categoryId: document.getElementById("itemCategory").value,
    image: itemImageData,
    unit: document.getElementById("itemUnit").value, quantity: Number(document.getElementById("itemQty").value),
    price: Number(document.getElementById("itemPrice").value), reorder: Number(document.getElementById("itemReorder").value)
  });

  saveState();
  itemImageData = "";
  e.target.reset();
  e.target.classList.add("hidden");
  renderInventory();
  showToast("Inventory item saved");
});

document.getElementById("itemImage").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) {
    itemImageData = "";
    return;
  }
  if (!file.type.startsWith("image/")) {
    showToast("Please select an image file");
    e.target.value = "";
    itemImageData = "";
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showToast("Product image must be 2 MB or smaller");
    e.target.value = "";
    itemImageData = "";
    return;
  }
  const reader = new FileReader();
  itemImageData = await new Promise(resolve => {
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
});

document.getElementById("customerForm").addEventListener("submit", e => {
  e.preventDefault();
  const items = [...document.querySelectorAll("#customerItemLines tr")].map(tr => {
    const subtotal = Number(tr.querySelector(".customer-item-subtotal").value) || 0;
    const interestRate = Number(tr.querySelector(".customer-item-interest").value) || 0;
    return {
      description: tr.querySelector(".customer-item-description").value.trim(),
      quantity: Number(tr.querySelector(".customer-item-qty").value) || 0,
      unit: tr.querySelector(".customer-item-unit").value,
      subtotal,
      interestRate,
      total: subtotal * (1 + interestRate / 100)
    };
  }).filter(i => i.description || i.unit || i.subtotal || i.interestRate);
  if (items.some(i => !i.description || !i.unit || i.quantity <= 0)) {
    showToast("Complete every borrowed item line");
    return;
  }
  const customerData = {
    name: document.getElementById("customerName").value.trim(),
    account: document.getElementById("customerAccount").value.trim(),
    address: document.getElementById("customerAddress").value.trim(),
    phone: document.getElementById("customerPhone").value.trim(),
    email: document.getElementById("customerEmail").value.trim(),
    borrowed: Number(document.getElementById("customerBorrowed").value) || 0,
    creditedDate: document.getElementById("customerCreditedDate").value,
    signature: document.getElementById("customerSignature").value.trim(),
    documents: { ...customerDocumentData },
    repayments: editingCustomerId
      ? state.customers.find(c => c.id === editingCustomerId)?.repayments || []
      : [],
    items
  };
  const duplicateAccount = state.customers.some(customer =>
    customer.account.toLowerCase() === customerData.account.toLowerCase()
    && customer.id !== editingCustomerId
  );
  if (duplicateAccount) {
    showToast("That account number already exists");
    return;
  }
  if (editingCustomerId) {
    const index = state.customers.findIndex(c => c.id === editingCustomerId);
    if (index >= 0) state.customers[index] = { ...state.customers[index], ...customerData };
  } else {
    state.customers.push({ id: uid("C"), ...customerData });
  }
  const wasEditing = Boolean(editingCustomerId);
  saveState();
  closeCustomerForm();
  renderCustomers();
  showToast(wasEditing ? "Customer updated" : "Customer saved");
});

document.getElementById("repaymentForm").addEventListener("submit", e => {
  e.preventDefault();
  const customerId = document.getElementById("repaymentCustomer").value;
  const customer = state.customers.find(c => c.id === customerId);
  const amount = Number(document.getElementById("repaymentAmount").value);
  if (!customer) {
    showToast("Select a customer");
    return;
  }
  const paid = customer.repayments.reduce((sum, payment) => sum + payment.amount, 0);
  const pending = Math.max(0, customer.borrowed - paid);
  if (amount > pending) {
    showToast(`Repayment cannot exceed pending balance of ${money(pending)}`);
    return;
  }
  customer.repayments.push({
    id: uid("P"),
    date: document.getElementById("repaymentDate").value,
    amount,
    method: document.getElementById("repaymentMethod").value,
    specific: document.getElementById("repaymentSpecific").value.trim()
  });
  const paymentMethod = document.getElementById("repaymentMethod").value;
  state.journal.push(
    { id: uid("J"), date: document.getElementById("repaymentDate").value, reference: `RP-${customer.account}`, account: "Accounts Receivable", description: `Repayment from ${customer.name}`, debit: 0, credit: amount },
    { id: uid("J"), date: document.getElementById("repaymentDate").value, reference: `RP-${customer.account}`, account: paymentMethod, description: `${paymentMethod} repayment from ${customer.name}`, debit: amount, credit: 0 }
  );
  saveState();
  e.target.reset();
  e.target.classList.add("hidden");
  renderCustomers();
  renderFinancial();
  showToast("Repayment recorded");
});

document.getElementById("inventoryTable").addEventListener("click", e => {
  const deleteButton = e.target.closest(".delete-item");
  if (!deleteButton) return;
  state.items = state.items.filter(i => i.id !== deleteButton.dataset.id);
  saveState(); renderInventory(); showToast("Item deleted");
});

document.getElementById("categoryTable").addEventListener("click", e => {
  const editButton = e.target.closest(".edit-category");
  const deleteButton = e.target.closest(".delete-category");
  if (editButton) {
    const category = state.categories.find(c => c.id === editButton.dataset.id);
    if (!category) return;
    editingCategoryId = category.id;
    document.getElementById("categoryName").value = category.name;
    document.getElementById("categorySubmit").textContent = "Update Category";
    document.getElementById("categoryForm").classList.remove("hidden");
  }
  if (deleteButton && confirm("Delete this category? Items will become Uncategorized.")) {
    if (INITIAL_CATEGORIES.some(category => category.id === deleteButton.dataset.id)) {
      showToast("Built-in categories cannot be deleted");
      return;
    }
    state.categories = state.categories.filter(c => c.id !== deleteButton.dataset.id);
    state.items.forEach(item => {
      if (item.categoryId === deleteButton.dataset.id) item.categoryId = "";
    });
    saveState();
    renderInventory();
    showToast("Category deleted");
  }
});
document.getElementById("customerAccounts").addEventListener("click", e => {
  const editButton = e.target.closest(".edit-customer");
  const deleteButton = e.target.closest(".delete-customer");
  const printButton = e.target.closest(".print-customer-account");
  if (printButton) printCustomerAccount(printButton.dataset.id);
  if (editButton) {
    const customer = state.customers.find(c => c.id === editButton.dataset.id);
    if (customer) openCustomerForm(customer);
  }
  if (deleteButton && confirm("Delete this customer?")) {
    state.customers = state.customers.filter(c => c.id !== deleteButton.dataset.id);
    saveState();
    renderCustomers();
    showToast("Customer deleted");
  }
});

document.getElementById("filterJournal").addEventListener("click", () =>
  renderJournal(document.getElementById("journalFrom").value, document.getElementById("journalTo").value)
);
document.getElementById("journalSelectAll").addEventListener("change", e => {
  const entries = state.journal.filter(entry =>
    (!document.getElementById("journalFrom").value || entry.date >= document.getElementById("journalFrom").value)
    && (!document.getElementById("journalTo").value || entry.date <= document.getElementById("journalTo").value)
  );
  entries.forEach(entry => {
    if (e.target.checked) selectedJournalIds.add(entry.id);
    else selectedJournalIds.delete(entry.id);
  });
  renderJournal(document.getElementById("journalFrom").value, document.getElementById("journalTo").value);
});
document.getElementById("journalTable").addEventListener("change", e => {
  const checkbox = e.target.closest(".journal-row-select");
  if (!checkbox) return;
  if (checkbox.checked) selectedJournalIds.add(checkbox.dataset.id);
  else selectedJournalIds.delete(checkbox.dataset.id);
  renderJournal(document.getElementById("journalFrom").value, document.getElementById("journalTo").value);
});
document.getElementById("journalTable").addEventListener("click", e => {
  const editButton = e.target.closest(".edit-journal");
  const deleteButton = e.target.closest(".delete-journal");
  if (editButton) editJournalEntry(editButton.dataset.id);
  if (deleteButton) deleteJournalEntries([deleteButton.dataset.id]);
});
document.getElementById("journalDeleteSelected").addEventListener("click", () =>
  deleteJournalEntries([...selectedJournalIds])
);
document.getElementById("financialSelectAll").addEventListener("change", e => {
  const accounts = [...new Set(state.journal.map(entry => entry.account))];
  accounts.forEach(account => {
    if (e.target.checked) selectedFinancialAccounts.add(account);
    else selectedFinancialAccounts.delete(account);
  });
  renderFinancial();
});
document.getElementById("financialTable").addEventListener("change", e => {
  const checkbox = e.target.closest(".financial-row-select");
  if (!checkbox) return;
  if (checkbox.checked) selectedFinancialAccounts.add(checkbox.dataset.account);
  else selectedFinancialAccounts.delete(checkbox.dataset.account);
  renderFinancial();
});
document.getElementById("financialTable").addEventListener("click", e => {
  const editButton = e.target.closest(".edit-financial-account");
  const deleteButton = e.target.closest(".delete-financial-account");
  if (editButton) editFinancialAccount(editButton.dataset.account);
  if (deleteButton) deleteFinancialAccounts([deleteButton.dataset.account]);
});
document.getElementById("financialDeleteSelected").addEventListener("click", () =>
  deleteFinancialAccounts([...selectedFinancialAccounts])
);
document.getElementById("printPos").addEventListener("click", () => printView("pos"));
document.getElementById("printDashboard").addEventListener("click", () => printView("dashboard"));
document.getElementById("printInventory").addEventListener("click", () => printView("inventory"));
document.getElementById("printCustomers").addEventListener("click", () => printView("customers"));
document.getElementById("printJournal").addEventListener("click", () => printView("journal"));
document.getElementById("printFinancial").addEventListener("click", () => printView("financial"));

document.getElementById("today").textContent = new Intl.DateTimeFormat("en-PH", { dateStyle: "long" }).format(new Date());
applyTheme();
initializeAuth();
navigate("dashboard");
