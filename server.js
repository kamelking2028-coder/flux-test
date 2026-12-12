
const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors({
  origin: "https://kamelking2028-coder.github.io"
}));

// Un peu plus grand pour recevoir une image encodée en base64
app.use(express.json({ limit: "20mb" }));

// ==================================================
// ANCIENNE ROUTE : GENERATION D'IMAGES
// CONSERVEE
// ==================================================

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

// ==================================================
// NOUVELLE ROUTE : GENERATION DE VIDEOS WAN 2.2
// ==================================================

let gradioClientPromise = null;

async function getGradioClient() {
  if (!gradioClientPromise) {
    gradioClientPromise = (async () => {
      const { Client } = await import("@gradio/client");

      const token = process.env.HF_KEY;

      if (!token) {
        throw new Error("La variable HF_KEY est absente sur Render.");
      }

      return await Client.connect(
        "hf-Asdqqq/wan2-2-i2v-v3",
        { token }
      );
    })();
  }

  return gradioClientPromise;
}

app.post("/api/video", async (req, res) => {
  try {
    const { imageBase64, prompt, mimeType } = req.body;

    if (!process.env.HF_KEY) {
      return res.status(500).json({
        error: "HF_KEY absente dans les variables Render."
      });
    }

    if (!imageBase64) {
      return res.status(400).json({
        error: "Image manquante."
      });
    }

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({
        error: "Description de la vidéo manquante."
      });
    }

    // Accepte une image base64 avec ou sans préfixe data:
    const cleanBase64 = imageBase64.replace(
      /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
      ""
    );

    const imageBuffer = Buffer.from(cleanBase64, "base64");

    if (!imageBuffer.length) {
      return res.status(400).json({
        error: "Le fichier image est invalide."
      });
    }

    console.log("Connexion au Space Wan 2.2...");

    const { handle_file } = await import("@gradio/client");
    const client = await getGradioClient();

    const imageFile = handle_file(imageBuffer);

    console.log("Envoi de l'image à Wan 2.2...");

    const result = await client.predict("/generate_video", [
      imageFile,                 // input_image
      null,                      // last_image
      prompt,                    // prompt
      6,                         // steps
      "",                        // negative_prompt
      3.5,                       // duration_seconds
      1,                         // guidance_scale
      1,                         // guidance_scale_2
      42,                        // seed
      true,                      // randomize_seed
      6,                         // quality
      "UniPCMultistep",           // scheduler
      3,                         // flow_shift
      "16",                      // frame_multiplier
      true,                      // safe_mode
      [],                        // lora_groups
      true                       // video_component
    ]);

    const videoFile = result.data && result.data[0];

    if (!videoFile || !videoFile.url) {
      console.error("Réponse Gradio inattendue:", result.data);

      return res.status(502).json({
        error: "Wan 2.2 n'a pas renvoyé de fichier vidéo exploitable."
      });
    }

    console.log("Vidéo générée. Récupération du fichier...");

    const videoResponse = await fetch(videoFile.url);

    if (!videoResponse.ok) {
      throw new Error("Impossible de récupérer la vidéo générée.");
    }

    const videoBuffer = Buffer.from(
      await videoResponse.arrayBuffer()
    );

    res.setHeader(
      "Content-Type",
      videoResponse.headers.get("content-type") || "video/mp4"
    );

    res.setHeader(
      "Content-Disposition",
      'inline; filename="flux-ia-video.mp4"'
    );

    res.send(videoBuffer);

    console.log("Vidéo envoyée avec succès.");

  } catch (error) {
    console.error("Erreur génération vidéo:", error);

    res.status(500).json({
      error: error.message || "Erreur pendant la génération vidéo."
    });
  }
});

// ==================================================
// DEMARRAGE DU SERVEUR
// ==================================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("FLUX-IA démarré sur le port " + PORT);
});



