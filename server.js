
const express = require("express");
const cors = require("cors");
const { InferenceClient } = require("@huggingface/inference");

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
      return res.status(500).json({ error: "HF_KEY absente sur Render" });
    }

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ error: "Prompt manquant" });
    }

    const client = new InferenceClient(token);

    const image = await client.textToImage({
      provider: "auto",
      model: "black-forest-labs/FLUX.1-schnell",
      inputs: prompt,
      parameters: { num_inference_steps: 5 }
    });

    const buffer = Buffer.from(await image.arrayBuffer());

    res.json({
      model: "FLUX.1-schnell",
      image_base64: buffer.toString("base64")
    });

  } catch (error) {
    console.error("Erreur FLUX:", error);
    res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`FLUX-IA démarré sur le port ${PORT}`);
});

