export type PricedLine = {
  sku: string;
  qty: number;
  lineNet: number | null;
};

export type OrderMoney = {
  goodsNet: number | null;
  orderNet: number | null;
  lines: PricedLine[];
};

function moneyUnits(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function moneySame(left: number | null | undefined, right: number | null | undefined) {
  return moneyUnits(left) === moneyUnits(right);
}

function lineToken(line: PricedLine) {
  const qty = Number.isFinite(line.qty) ? Math.round(line.qty * 10000) / 10000 : 0;
  const net = line.lineNet == null || !Number.isFinite(line.lineNet) ? "" : (Math.round(line.lineNet * 100) / 100).toFixed(2);
  return `${line.sku}|${qty}|${net}`;
}

export function lineKey(lines: PricedLine[]) {
  return lines.map(lineToken).sort().join("\n");
}

/** True when the Cin7 order total or lines differ from the priced draft. */
export function orderMoneyChanged(draft: OrderMoney, current: OrderMoney) {
  return !moneySame(draft.goodsNet, current.goodsNet)
    || !moneySame(draft.orderNet, current.orderNet)
    || lineKey(draft.lines) !== lineKey(current.lines);
}
