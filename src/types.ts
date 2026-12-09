export type Payment = 'cash' | 'online';

/** 'live' = rung up on the Sell screen; 'summary' = a day's totals typed in on Past days. */
export type EntrySource = 'live' | 'summary';

export interface Product {
  id: string;
  name: string;
  price: number;
  active: boolean;
  sortOrder: number;
}

export interface Ingredient {
  id: string;
  name: string;
  unit: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
}

export interface Order {
  id: string;
  createdAt: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  /** null while the order is on hold (the customer pays when they collect it) */
  payment: Payment | null;
  day: string;
  /** Who an on-hold order is for; kept after it is paid */
  customer: { name: string; phone: string } | null;
  paidAt: string | null;
  note: string;
  sessionId: string | null;
  source: EntrySource;
}

/** One run of the stall clock and what was sold during it. */
export interface StallSession {
  id: string;
  number: number;
  day: string;
  start: string;
  end: string | null;
  running: boolean;
  durationMs: number;
  startedBy: string | null;
  stoppedBy: string | null;
  source: EntrySource;
  orderCount: number;
  units: number;
  unitsByProduct: Record<string, number>;
  gross: number;
  discount: number;
  net: number;
  cash: number;
  online: number;
  unitsPerHour: number | null;
}

export interface SessionLog {
  from: string;
  to: string;
  products: { productId: string; name: string }[];
  totals: {
    sessionCount: number;
    durationMs: number;
    orderCount: number;
    units: number;
    net: number;
    cash: number;
    online: number;
    unitsPerHour: number | null;
  };
  sessions: StallSession[];
  outside: { day: string; orderCount: number; units: number; net: number }[];
}

export interface Takings {
  orderCount: number;
  units: number;
  gross: number;
  discount: number;
  net: number;
  cash: number;
  online: number;
}

export interface Branch {
  id: string;
  name: string;
  active: boolean;
  /** Flavour id → its price at this branch; a flavour not listed sells at its menu price */
  prices: Record<string, number>;
}

export interface DayView {
  day: string;
  /** The branch these figures are for */
  branchId: string;
  branchName: string;
  /** The stall stayed closed this day */
  off: boolean;
  serverTime: string;
  sessions: StallSession[];
  currentSession: StallSession | null;
  running: boolean;
  workedMs: number;
  /** held: set aside for orders on hold, not counted as sold yet */
  byProduct: { productId: string; name: string; sold: number; held: number; prepared: number | null }[];
  summary: Takings & { heldCount: number; heldTotal: number };
  orders: Order[];
  /** Every order on hold, from any day */
  held: Order[];
}

export interface Purchase {
  id: string;
  date: string;
  item: string;
  quantity: number | null;
  unit: string;
  amount: number;
  note: string;
  /** null for purchases saved before cash or online was asked */
  payment: Payment | null;
  createdAt: string;
}

export interface ReportDay extends Takings {
  day: string;
  unitsByProduct: Record<string, number>;
  prepared: number | null;
  spend: number;
  usedCost: number;
  sessionCount: number;
  workedMs: number;
  entered: boolean;
  off: boolean;
}

/** All sales and all purchases since the first one recorded. */
export interface AllTime {
  /** The month these figures are for ("2026-11"); null = everything so far */
  month?: string | null;
  /** The branch these sales are for; null = every branch (and then spend and profit are included) */
  branchId?: string | null;
  since: string | null;
  sold: number;
  cash?: number;
  online?: number;
  /** All discounts given so far; an older server does not send it */
  discount?: number;
  discountOrders?: number;
  spent: number;
  profit: number;
  units: number;
  orderCount: number;
}

export interface Report {
  from: string;
  /** The branch the sales are for; null = every branch */
  branchId?: string | null;
  to: string;
  totals: Takings & {
    spend: number;
    usedCost: number;
    usageLogged: boolean;
    costPerTiramisu: number | null;
    profit: number;
    workedMs: number;
    stallDays: number;
    daysOff: number;
    unitsPerHour: number | null;
  };
  products: { productId: string; name: string; units: number; gross: number }[];
  /** Money in from sales and out on purchases, by how it was paid; unmarked = purchases saved before cash or online was asked */
  byPayment?: {
    cash: PaymentFlow;
    online: PaymentFlow;
    unmarked: { spent: number; purchases: number };
  };
  spendByItem: { item: string; amount: number }[];
  days: ReportDay[];
}

export interface UsageEntry {
  id: string;
  date: string;
  ingredientId: string;
  name: string;
  quantity: number;
  unit: string;
  unitCost: number;
  cost: number;
  costSource: 'average' | 'manual';
  note: string;
  createdAt: string;
}

export interface StockItem {
  ingredientId: string;
  name: string;
  unit: string;
  boughtQty: number;
  boughtAmount: number;
  unpricedPurchases: number;
  unitCost: number | null;
  usedQty: number;
  usedCost: number;
  leftQty: number;
  leftValue: number;
  lastUsed: string | null;
}

export interface EntryLine {
  productId: string;
  qty: number;
}

/** A whole day's sales typed in afterwards, on Past days. */
export interface DayEntry {
  day: string;
  branchId: string;
  branchName: string;
  exists: boolean;
  off: boolean;
  opened: string | null;
  closed: string | null;
  cash: { items: EntryLine[]; discount: number };
  online: { items: EntryLine[]; discount: number };
  prepared: EntryLine[];
  /** price: what this day sold at (saved before, else today's menu); menuPrice: today's menu */
  products: { productId: string; name: string; price: number; menuPrice: number; active: boolean }[];
  live: { orderCount: number; units: number; net: number; cash: number; online: number; sessionCount: number };
  /** The whole day: Sell orders and the typed-in total together (missing from older servers) */
  sold?: {
    orderCount: number;
    units: number;
    gross: number;
    discount: number;
    net: number;
    cash: number;
    online: number;
    byProduct: { productId: string; name: string; units: number }[];
  };
}

export interface DayEntryInput {
  opened: string | null;
  closed: string | null;
  cash: { items: EntryLine[]; discount: number };
  online: { items: EntryLine[]; discount: number };
  prepared: EntryLine[] | null;
  prices: { productId: string; price: number }[];
}

export interface PaymentFlow {
  /** Takings paid this way */
  sold: number;
  orders: number;
  /** Purchases paid this way */
  spent: number;
  purchases: number;
}

/** A shareable page where people at one place book tiramisu ahead (/order/<slug>). */
export type EventKind = 'preorder' | 'stall';

export interface PreorderLinkInput {
  /** 'preorder': people book ahead on a shared page; 'stall': a stall held there, selling from stock taken along */
  kind: EventKind;
  place: string;
  /** Stall events: flavour id → how many are taken along */
  stock: Record<string, number>;
  branchId: string;
  productIds: string[];
  /** Flavour id → this page's own price; a flavour left out costs its branch price */
  prices: Record<string, number>;
  message: string;
  pickup: string;
  /** ISO time orders stop; null = until switched off */
  closesAt: string | null;
  /** Most tiramisu booked through the page; null = no limit */
  maxUnits: number | null;
  maxPerOrder: number;
  active: boolean;
}

export interface PreorderLink extends PreorderLinkInput {
  id: string;
  slug: string;
  /** Taking orders right now */
  open: boolean;
  createdAt: string;
  pending: { orders: number; units: number; total: number };
  /** Money taken for this page, after discounts */
  collected: { orders: number; units: number; paid: number; discount: number; cash: number; online: number };
  cancelled: { orders: number };
  /** The flavours on sale, at this event's prices */
  flavours: { id: string; name: string; price: number }[];
  /** Stall events only: flavour id → how many were sold */
  sold?: Record<string, number>;
  sales?: { orders: number; units: number; total: number; discount: number; cash: number; online: number };
}

/** A sale at a stall event */
export interface EventSale {
  id: string;
  items: { productId: string; name: string; unitPrice: number; qty: number }[];
  subtotal: number;
  discount: number;
  total: number;
  payment: Payment;
  createdAt: string;
}

export type PreorderStatus = 'pending' | 'collected' | 'cancelled';

export interface Preorder {
  id: string;
  linkId: string;
  place?: string;
  code: string;
  name: string;
  phone: string;
  note: string;
  items: { productId: string; name: string; unitPrice: number; qty: number }[];
  total: number;
  status: PreorderStatus;
  /** Set once collected */
  discount: number;
  paid: number;
  payment: Payment | null;
  collectedAt: string | null;
  createdAt: string;
}

export interface PublicPreorderPage {
  place: string;
  message: string;
  pickup: string;
  closesAt: string | null;
  maxPerOrder: number;
  /** Tiramisu still free to book; null = no limit */
  left: number | null;
  /** Why it is not taking orders: switched off, past closing time, all booked */
  closed: 'off' | 'time' | 'full' | null;
  flavours: { id: string; name: string; price: number }[];
}
