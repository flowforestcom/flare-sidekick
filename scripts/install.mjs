import { access, copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const vault = process.argv[2] ?? process.env.OBSIDIAN_VAULT;

if (!vault) {
	console.error("Usage: npm run install:vault -- /path/to/vault");
	process.exit(1);
}

const manifest = JSON.parse(await readFile("manifest.json", "utf8"));
const destination = path.join(vault, ".obsidian", "plugins", manifest.id);
await mkdir(destination, { recursive: true });

for (const file of ["main.js", "manifest.json", "versions.json"]) {
	try {
		await access(file);
	} catch {
		if (file === "main.js") {
			console.error("main.js is missing. Run npm run build first.");
			process.exit(1);
		}
		continue;
	}
	await copyFile(file, path.join(destination, file));
}

console.log(`Copied ${manifest.name} into ${destination}`);
console.log("Reload Obsidian, then enable it in Settings, Community plugins.");
