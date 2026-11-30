const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

export function validateRecipeRequest(body) {
  const profile = body?.profile;
  const pantry = body?.pantry;
  const selectedIngredients = body?.selectedIngredients;

  if (
    !profile ||
    typeof profile.name !== "string" ||
    !profile.name.trim() ||
    !Number.isInteger(Number(profile.servings)) ||
    Number(profile.servings) < 1 ||
    Number(profile.servings) > 30 ||
    typeof profile.diet !== "string"
  ) {
    throw new Error("O perfil ativo é inválido.");
  }
  if (
    !Array.isArray(profile.allergies) ||
    !profile.allergies.every((item) => typeof item === "string") ||
    !Array.isArray(profile.excluded) ||
    !profile.excluded.every((item) => typeof item === "string")
  ) {
    throw new Error("As restrições do perfil são inválidas.");
  }
  if (!Array.isArray(pantry) || !Array.isArray(selectedIngredients)) {
    throw new Error("Seleciona ingredientes da despensa.");
  }

  const productsByName = new Map(
    pantry
      .filter(
        (item) =>
          item &&
          typeof item.name === "string" &&
          typeof item.unit === "string" &&
          Number.isFinite(Number(item.quantity)) &&
          Number(item.quantity) > 0,
      )
      .map((item) => [normalize(item.name), item]),
  );
  const selected = [...new Set(selectedIngredients.map(normalize))];
  if (
    !selected.length ||
    selected.length > 20 ||
    selected.some((name) => !name || !productsByName.has(name))
  ) {
    throw new Error("Seleciona ingredientes válidos que existam na despensa.");
  }

  return {
    profile: {
      name: profile.name.trim(),
      servings: Number(profile.servings),
      diet: profile.diet.trim(),
      allergies: profile.allergies.map((item) => item.trim()).filter(Boolean),
      excluded: profile.excluded.map((item) => item.trim()).filter(Boolean),
    },
    selectedProducts: selected.map((name) => {
      const { name: productName, quantity, unit, priority } = productsByName.get(name);
      return {
        name: productName.trim(),
        quantity: Number(quantity),
        unit: unit.trim(),
        priority: priority === true,
      };
    }),

    // Receitas já mostradas ("Gerar outra receita"): a IA não as deve repetir.
    previousRecipes: (Array.isArray(body?.previousRecipes) ? body.previousRecipes : [])
      .filter((name) => typeof name === "string" && name.trim())
      .map((name) => name.trim().slice(0, 120))
      .slice(-10),
  };
}

export function getMissingSelectedIngredients(candidate, selectedProducts) {
  const recipeNames = new Set(
    (Array.isArray(candidate?.ingredients) ? candidate.ingredients : [])
      .filter((ingredient) => ingredient && typeof ingredient.name === "string")
      .map((ingredient) => normalize(ingredient.name)),
  );
  return selectedProducts
    .filter((product) => !recipeNames.has(normalize(product.name)))
    .map((product) => product.name);
}

export function validateGeneratedRecipe(candidate, { profile, selectedProducts }) {
  if (
    !candidate ||
    typeof candidate.name !== "string" ||
    !candidate.name.trim() ||
    !Number.isInteger(candidate.preparationTime) ||
    candidate.preparationTime < 1 ||
    candidate.preparationTime > 600 ||
    candidate.servings !== profile.servings ||
    !Array.isArray(candidate.ingredients) ||
    candidate.ingredients.length < 1 ||
    candidate.ingredients.length > 20 ||
    !Array.isArray(candidate.steps) ||
    candidate.steps.length < 1
  ) {
    throw new Error("A IA devolveu uma receita incompleta.");
  }

  const ingredients = candidate.ingredients.map((ingredient) => {
    if (
      !ingredient ||
      typeof ingredient.name !== "string" ||
      !ingredient.name.trim() ||
      typeof ingredient.quantity !== "string" &&
        typeof ingredient.quantity !== "number" ||
      !String(ingredient.quantity).trim() ||
      typeof ingredient.unit !== "string" ||
      !ingredient.unit.trim()
    ) {
      throw new Error("A IA devolveu uma receita sem quantidades completas.");
    }
    return {
      name: ingredient.name.trim(),
      quantity: String(ingredient.quantity).trim(),
      unit: ingredient.unit.trim(),
    };
  });

  const omittedSelectedIngredients = getMissingSelectedIngredients(
    { ingredients },
    selectedProducts,
  );

  const steps = candidate.steps
    .filter((step) => typeof step === "string")
    .map((step) => step.trim())
    .filter(Boolean);
  if (!steps.length) {
    throw new Error("A IA devolveu uma receita sem passos de preparação.");
  }

  // Conflitos com alergias, excluídos ou dieta não são rejeitados aqui: a app mostra
  // um aviso, impede que a receita seja guardada e oferece gerar outra (ST-126/ST-127).

  return {
    name: candidate.name.trim(),
    preparationTime: candidate.preparationTime,
    servings: candidate.servings,
    ingredients,
    omittedSelectedIngredients,
    steps,
  };
}
