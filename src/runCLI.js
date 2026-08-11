import chalk from "chalk";
import { input, select } from "@inquirer/prompts";
import { loadModules } from "./modules/loadModules.js";

export async function runCLI() {
  const modulo = await select({
    message: "Nombre del módulo:",
    choices: [
      {
        name: "mangasin",
        value: "mangasin",
      },
    ],
  });

  const url = await input({
    message: "URL del capítulo:",
  });

  if (!modulo || !url) {
    console.error(`${chalk.red("✗")} Uso: senpaidl <modulo> <url>`);
    process.exit(1);
  }

  const modulos = await loadModules();

  if (modulos.has(modulo)) {
    const module = modulos.get(modulo);
    await module.execute({ url });
  } else {
    console.error(`${chalk.red("✗")} Módulo "${modulo}" no encontrado.`);
    process.exit(1);
  }
}
