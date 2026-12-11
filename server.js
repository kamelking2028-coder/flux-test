
const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors({
  origin: "https://kamelking2028-coder.github.io"
}));

app.use(express.json({ limit: "2mb" }));

app.post("/api.php", async (req, res) => {
  try {
    const prompt = req.body.prompt;
    const token = process.env.HF_KEY;

    if (!token) {
      return res.status(500).json({ error: "HF_KEY absente" });
    }

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ error: "Prompt manquant" });
    }

    const response = await fetch(
      "https://api-inference.huggingface.co/models/prompthero/openjourney-v4",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          inputs: prompt,
          options: { use_cache: false }
        })
      }
    );

    if (!response.ok) {
      const error = await response.text();
      return res.status(response.status).json({ error });
    }

    const image = Buffer.from(await response.arrayBuffer());

    res.json({
      model: "openjourney",
      image_base64: image.toString("base64")
    });

  } catch (error) {
    console.error("Erreur OpenJourney:", error);
    res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("FLUX-IA démarré sur le port " + PORT);
});


