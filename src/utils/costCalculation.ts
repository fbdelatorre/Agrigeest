import type { ProductUsage, Product, Operation, Area } from '../types';

export type CostSource = 'snapshot' | 'fallback' | 'unknown';

export interface UsageCostResult {
  cost: number;
  source: CostSource;
  productName: string;
  unit: string;
}

export interface OperationCostResult {
  knownCost: number;
  hasUnknownCost: boolean;
  hasEstimatedCost: boolean;
  perUsage: UsageCostResult[];
}

export function calculateUsageCost(
  usage: ProductUsage,
  getProductById: (id: string) => Product | undefined
): UsageCostResult {
  const product = getProductById(usage.productId);

  if (
    usage.unitPriceSnapshot !== undefined &&
    usage.unitPriceSnapshot !== null &&
    Number.isFinite(usage.unitPriceSnapshot) && usage.unitPriceSnapshot >= 0 && Number.isFinite(usage.quantity) && usage.quantity >= 0 && Number.isFinite(usage.quantity * usage.unitPriceSnapshot)
  ) {
    return {
      cost: usage.quantity * usage.unitPriceSnapshot,
      source: 'snapshot',
      productName: usage.productNameSnapshot || product?.name || (product ? product.name : 'Produto removido'),
      unit: usage.unitSnapshot || product?.unit || '',
    };
  }

  if (product && Number.isFinite(product.price) && product.price >= 0 && Number.isFinite(usage.quantity) && usage.quantity >= 0 && Number.isFinite(usage.quantity * product.price)) {
    return {
      cost: usage.quantity * product.price,
      source: 'fallback',
      productName: product.name,
      unit: product.unit,
    };
  }

  return {
    cost: 0,
    source: 'unknown',
    productName: usage.productNameSnapshot || 'Produto removido',
    unit: usage.unitSnapshot || '',
  };
}

export function calculateOperationCost(
  operation: Operation,
  getProductById: (id: string) => Product | undefined
): OperationCostResult {
  const perUsage: UsageCostResult[] = [];
  let knownCost = 0;
  let hasUnknownCost = false;
  let hasEstimatedCost = false;

  if (operation.productsUsed && operation.productsUsed.length > 0) {
    for (const usage of operation.productsUsed) {
      const result = calculateUsageCost(usage, getProductById);
      perUsage.push(result);

      if (result.source === 'unknown') {
        hasUnknownCost = true;
      } else if (result.source === 'fallback') {
        hasEstimatedCost = true;
        knownCost += result.cost;
      } else {
        knownCost += result.cost;
      }
    }
  }

  return { knownCost, hasUnknownCost, hasEstimatedCost, perUsage };
}

export function summarizeProductUsage(operations: Operation[], getProductById: (id: string) => Product | undefined) {
  const products: Record<string, {quantity: number; totalCost: number; knownQuantity: number; name: string; unit: string; hasUnknownCost: boolean}> = {};
  let hasUnknownCost = false, hasEstimatedCost = false;
  for (const operation of operations) for (const usage of operation.productsUsed ?? []) {
    const result = calculateUsageCost(usage, getProductById);
    const summary = products[usage.productId] ??= {quantity: 0, totalCost: 0, knownQuantity: 0,
      name: result.productName, unit: result.unit, hasUnknownCost: false};
    if (Number.isFinite(usage.quantity) && usage.quantity >= 0) summary.quantity += usage.quantity;
    if (result.source === 'unknown') { summary.hasUnknownCost = true; hasUnknownCost = true; }
    else { summary.totalCost += result.cost; summary.knownQuantity += usage.quantity; }
    hasEstimatedCost ||= result.source === 'fallback';
  }
  return {products, hasUnknownCost, hasEstimatedCost};
}

export function getEffectiveArea(operation: Operation, area?: Area): number {
  if (Number.isFinite(operation.operationSize) && operation.operationSize > 0) return operation.operationSize;
  return area && Number.isFinite(area.size) && area.size > 0 ? area.size : 0;
}

export function areaInHectares(size: number, unit: Area['unit']): number {
  return size * (unit === 'acre' ? 0.40468564224 : unit === 'squareMeter' ? 0.0001 : 1);
}

export function calculateAreaCost(operations: Operation[], area: Area, getProductById: (id: string) => Product | undefined) {
  let totalSpent = 0, hasUnknownCost = false, hasEstimatedCost = false;
  for (const operation of operations) {
    const cost = calculateOperationCost(operation, getProductById);
    totalSpent += cost.knownCost;
    hasUnknownCost ||= cost.hasUnknownCost;
    hasEstimatedCost ||= cost.hasEstimatedCost;
  }
  const hectares = areaInHectares(area.size, area.unit);
  return { totalSpent, costPerHectare: hectares > 0 ? totalSpent / hectares : 0, hasUnknownCost, hasEstimatedCost };
}

export function calculateCostPerHectare(
  operation: Operation,
  area: Area | undefined,
  getProductById: (id: string) => Product | undefined
): { costPerHectare: number; hasUnknownCost: boolean; hasEstimatedCost: boolean } {
  const { knownCost, hasUnknownCost, hasEstimatedCost } = calculateOperationCost(operation, getProductById);
  const effectiveArea = areaInHectares(getEffectiveArea(operation, area), area?.unit ?? 'hectare');
  const costPerHectare = effectiveArea > 0 ? knownCost / effectiveArea : 0;
  return { costPerHectare, hasUnknownCost, hasEstimatedCost };
}
