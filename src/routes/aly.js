const path = require("path");
const express = require("express");
const redeRoutes = require("./routes/redeRoutes");

const app = express();
app.use(express.json());

app.use("/public", express.static(path.join(__dirname, "public")));
app.use(express.static(path.join(__dirname, "public")));

app.get("/dashboard/raio-x-conectividade", (_req, res) => {
  res.sendFile(path.join(__dirname, "dashboard", "raio-X-Conectividade.html"));
});

app.use("/api/rede", redeRoutes);