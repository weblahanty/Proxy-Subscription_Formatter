import { readFileSync } from "node:fs";

export default readFileSync(new URL("./config.ini", import.meta.url), "utf8");
