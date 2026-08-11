import fs from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import pdfkit from "pdfkit";
import { chromium } from "playwright";
import chalk from "chalk";
import ora from "ora";
import { configPath } from "../../setup.js";
import { webpToJpg } from "../../utils/webpToJpg.js";

let spinner;

const sanitizeName = (name) =>
  (name || "manga").replace(/[\\/:*?"<>|]/g, "_").trim();

export default {
  name: "mangasin",
  execute: async ({ url }) => {
    let browser;

    try {
      console.clear();
      spinner = ora(chalk.white("Iniciando descarga")).start();
      const config = JSON.parse(fs.readFileSync(configPath, "utf8"));

      const args = [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-software-rasterizer",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-client-side-phishing-detection",
        "--disable-sync",
        "--disable-translate",
        "--disable-popup-blocking",
        "--disable-features=AudioServiceOutOfProcess,MediaFoundationPlatform,TranslateUI",
        "--single-process",
        "--mute-audio",
        "--hide-scrollbars",
        "--disable-breakpad",
        "--no-first-run",
        "--no-zygote",
        "--disable-blink-features=AutomationControlled",
        "--disable-renderer-backgrounding",
        "--disable-accelerated-2d-canvas",
        "--disable-web-security",
        "--disable-accelerated-jpeg-decoding",
        "--disable-accelerated-mjpeg-decode",
      ];

      spinner.text = "Abriendo navegador";
      if (config.navegador.ruta === "Default") {
        browser = await chromium.launch({ headless: true, args });
      } else {
        browser = await chromium.launch({
          executablePath: config.navegador.ruta,
          headless: true,
          args,
        });
      }

      const context = await browser.newContext();
      const page = await context.newPage();
      const timeout = 180000;

      spinner.text = "Cargando página";
      await page.goto(url, { waitUntil: "load", timeout });
      await page.waitForSelector("body", { timeout });

      const rawTitle = await page.title();
      const title = sanitizeName(rawTitle);

      spinner.text = "Obteniendo imágenes";

      const modeAll = page.locator("a#modeALL");
      try {
        await modeAll.waitFor({ state: "visible", timeout });
        await modeAll.click();
      } catch {
        throw new Error(
          "No se encontró el botón 'Ver todo' (#modeALL) en la página. ¿La URL es correcta?",
        );
      }

      await page.waitForSelector("div#all img", { state: "visible", timeout });
      const allDiv = await page.$("div#all");
      const imgHandles = await allDiv.$$("img");

      const imgs = (
        await Promise.all(
          imgHandles.map(async (img) => {
            const src =
              (await img.getAttribute("data-src")) ||
              (await img.getAttribute("src"));
            return src ? src.trim() : null;
          }),
        )
      ).filter(Boolean);

      if (imgs.length === 0) {
        throw new Error("No se encontraron imágenes para descargar.");
      }

      spinner.text = "Cerrando navegador";
      await browser.close();
      browser = null;

      const nameManga = sanitizeName(url.split("/")[4]);
      const dirManga = path.join(config.carpetaDeArchivos.ruta, nameManga);
      const outputPath = path.join(dirManga, `${title}.pdf`);

      spinner.text = `Creando carpeta: ${dirManga}`;
      fs.mkdirSync(dirManga, { recursive: true });

      spinner.text = "Generando PDF";
      const pdf = new pdfkit({
        compress: false,
        bufferPages: false,
        margin: 0,
        size: "A4",
      });
      const stream = fs.createWriteStream(outputPath);

      const pass = new PassThrough();
      let bytes = 0;

      pass.on("data", (chunk) => {
        bytes += chunk.length;
        spinner.text = `Procesando PDF ${(bytes / (1024 * 1024)).toFixed(2)} MB`;
      });

      pdf.pipe(pass).pipe(stream);

      let failedImages = 0;

      for (let i = 0; i < imgs.length; i++) {
        const img = imgs[i];

        try {
          const res = await fetch(img, {
            method: "GET",
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              Accept: "image/webp,image/apng,image/*,*/*;q=0.8",
              Referer: url,
              Origin: "https://m440.in",
            },
          });

          if (!res.ok) {
            throw new Error(`HTTP ${res.status} al descargar ${img}`);
          }

          const arrayBuffer = await res.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const jpg = await webpToJpg({ buffer });

          if (i > 0) pdf.addPage();

          pdf.image(jpg, {
            fit: [500, 800],
            align: "center",
            valign: "center",
            margins: 0,
          });
        } catch (imgErr) {
          failedImages++;
          console.error(`Error al procesar imagen ${i + 1}: ${imgErr.message}`);
        }
      }

      pdf.end();

      await new Promise((resolve, reject) => {
        stream.on("finish", resolve);
        stream.on("error", reject);
      });

      if (failedImages > 0) {
        spinner.warn(
          `Descarga completada con ${failedImages} imagen(es) fallida(s): ${chalk.cyan(outputPath)}`,
        );
      } else {
        spinner.succeed(`Descarga completada: ${chalk.cyan(outputPath)}`);
      }

      return { title, imgs };
    } catch (err) {
      console.error(err);
      if (spinner) spinner.fail(`Error: ${err.message}`);
      return { title: "", imgs: [] };
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  },
};
