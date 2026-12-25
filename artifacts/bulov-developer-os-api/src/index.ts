import express from "express";
import developerOsRouter from "./routes/developer-os";

const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer.");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.get("/api/healthz", (_req, res) => res.json({ status: "ok" }));
app.use("/api", developerOsRouter);
app.listen(port, "0.0.0.0", () => console.info("Bulov Developer OS API listening on port", port));
