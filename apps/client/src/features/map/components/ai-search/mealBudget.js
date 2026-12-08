/**
 * Recomputes meal market cards after the user marks ingredients they already
 * have at home. When nothing is marked, returns the server entries untouched.
 *
 * @param {object} params
 * @param {Array<{ name: string, found: boolean }>} params.shoppingList
 * @param {Array<any>} params.markets
 * @param {Set<string>} params.ownedIngredients
 * @param {number | null | undefined} params.weeklyBudget
 * @param {boolean} params.budgetOnly
 */
export const applyOwnedIngredients = ({
  shoppingList,
  markets,
  ownedIngredients,
  weeklyBudget,
  budgetOnly,
}) => {
  if (!ownedIngredients.size) {
    return { neededCount: shoppingList.length, markets };
  }

  const neededCount = shoppingList.filter(
    (item) => !ownedIngredients.has(item.name),
  ).length;

  if (neededCount === 0) {
    return { neededCount: 0, markets: [] };
  }

  const recalculated = markets
    .map((entry) => {
      let runningTotal = 0;
      const products = entry.products
        .filter((prod) => !ownedIngredients.has(prod.name))
        .map((prod) => {
          runningTotal += prod.price;
          return {
            ...prod,
            overflow:
              weeklyBudget != null ? runningTotal > weeklyBudget : false,
          };
        });

      const totalPrice = Math.round(runningTotal);
      const matchCount = products.length;
      const withinBudget =
        weeklyBudget != null ? totalPrice <= weeklyBudget : true;
      const overBudgetAmount =
        weeklyBudget != null ? Math.max(0, totalPrice - weeklyBudget) : 0;

      return {
        ...entry,
        products,
        matchCount,
        totalProducts: neededCount,
        complete: matchCount === neededCount,
        totalPrice,
        withinBudget,
        overBudgetAmount,
      };
    })
    .filter((entry) => entry.matchCount > 0)
    .filter((entry) => (!budgetOnly ? true : entry.withinBudget))
    .sort((a, b) => {
      if (a.complete !== b.complete) return a.complete ? -1 : 1;
      if (a.withinBudget !== b.withinBudget) return a.withinBudget ? -1 : 1;
      if (a.matchCount !== b.matchCount) return b.matchCount - a.matchCount;
      if (
        Number.isFinite(a.distance) &&
        Number.isFinite(b.distance) &&
        a.distance !== b.distance
      ) {
        return a.distance - b.distance;
      }
      return a.totalPrice - b.totalPrice;
    });

  return { neededCount, markets: recalculated };
};
