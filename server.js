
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
 // ==================================================
 // GENERATION VIDEO WAN 2.2
 // Lancement et suivi séparés
 // ==================================================

const { randomUUID } = require("crypto");

const videoJobs = new Map();

let gradioClientPromise = null;

async function getGradioClient() {
  if (!gradioClientPromise) {
    gradioClientPromise = (async () => {
      const { Client } = await import("@gradio/client");

      const token = process.env.HF_KEY;

      if (!token) {
        throw new Error("HF_KEY absente dans Render.");
      }
      return Client.connect(
        "hf-Asdqqq/wan2-2-i2v-v3",
         {
           token,
           events: ["data", "status"]
         }
     );
      
    })().catch(error => {
      gradioClientPromise = null;
      throw error;
    });
  }

  return gradioClientPromise;
}

// 1. Lancer une génération vidéo
app.post("/api/video/start", async (req, res) => {
  try {
    const { imageBase64, prompt } = req.body;

    if (!process.env.HF_KEY) {
      return res.status(500).json({
        error: "HF_KEY absente dans Render."
      });
    }

    if (!imageBase64 || !prompt || !prompt.trim()) {
      return res.status(400).json({
        error: "Image ou description manquante."
      });
    }

    const cleanBase64 = imageBase64.replace(
      /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
      ""
    );

    const imageBuffer = Buffer.from(cleanBase64, "base64");

    if (!imageBuffer.length) {
      return res.status(400).json({
        error: "Image invalide."
      });
    }

    const { handle_file } = await import("@gradio/client");
    const client = await getGradioClient();

    const imageFile = handle_file(imageBuffer);

    const jobId = randomUUID();

    videoJobs.set(jobId, {
      status: "queued",
      message: "Vidéo placée dans la file d'attente.",
      videoUrl: null,
      error: null
    });

    const submission = client.submit("/generate_video", [
      imageFile,
      null,
      prompt.trim(),
      6,
      "",
      3.5,
      1,
      1,
      42,
      true,
      6,
      "UniPCMultistep",
      3,
      "16",
      true,
      [],
      true
    ]);

    // Le travail continue indépendamment de la requête du navigateur.
    (async () => {
      try {
        for await (const msg of submission) {
          const job = videoJobs.get(jobId);
          if (!job) break;

          if (msg.type === "status") {
            job.status = msg.stage || "generating";
            job.message = msg.message ||
              (msg.stage === "pending"
                ? "En attente du GPU..."
                : "Génération vidéo en cours...");
            job.position = msg.position ?? null;
            job.eta = msg.eta ?? null;
          }

          if (msg.type === "data") {
            const video = msg.data && msg.data[0];

            if (video && video.url) {
              job.status = "complete";
              job.message = "Vidéo terminée !";
              job.videoUrl = video.url;
            }
          }
        }

        const job = videoJobs.get(jobId);

        if (job && job.status !== "complete") {
          job.status = "error";
          job.error = "La génération n'a pas renvoyé de vidéo.";
          job.message = job.error;
        }
      } catch (error) {
        console.error("Erreur Wan 2.2:", error);

        const job = videoJobs.get(jobId);

        if (job) {
          job.status = "error";
          job.error = error.message;
          job.message = "Échec de la génération vidéo.";
        }
      }
    })();

    res.json({
      success: true,
      jobId,
      message: "Génération vidéo lancée."
    });

  } catch (error) {
    console.error("Erreur lancement vidéo:", error);

    res.status(500).json({
      error: error.message
    });
  }
});

// 2. Consulter l'état de la génération
app.get("/api/video/status/:id", (req, res) => {
  const job = videoJobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      error: "Génération introuvable."
    });
  }

  res.json({
    status: job.status,
    message: job.message,
    position: job.position ?? null,
    eta: job.eta ?? null,
    error: job.error,
    videoReady: Boolean(job.videoUrl)
  });
});

// 3. Récupérer la vidéo terminée
app.get("/api/video/file/:id", async (req, res) => {
  try {
    const job = videoJobs.get(req.params.id);

    if (!job || !job.videoUrl) {
      return res.status(404).json({
        error: "Vidéo pas encore disponible."
      });
    }

    const response = await fetch(job.videoUrl);

    if (!response.ok) {
      throw new Error("Impossible de récupérer la vidéo.");
    }

    res.setHeader(
      "Content-Type",
      response.headers.get("content-type") || "video/mp4"
    );

    res.setHeader(
      "Content-Disposition",
      'inline; filename="flux-ia-video.mp4"'
    );

    const videoBuffer = Buffer.from(
      await response.arrayBuffer()
    );

    res.send(videoBuffer);

  } catch (error) {
    console.error("Erreur récupération vidéo:", error);

    res.status(500).json({
      error: error.message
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



