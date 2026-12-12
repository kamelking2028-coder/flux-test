(() => {
  'use strict';
  const API_URL = 'https://mute-cell-5c4e.kamelking2028.workers.dev/';
  //const API_URL = 'https://flux-ia-server.onrender.com/api.php';
  
  const DB_NAME = 'flux-ia-gallery';
  const STORE_NAME = 'images';
  const $ = (id) => document.getElementById(id);
  const promptInput = $('prompt');
  const generateButton = $('generate');
  const generateLabel = $('generate-label');
  const resultImage = $('result');
  const resultPanel = $('result-panel');
  const status = $('status');
  let currentImage = '';
  let currentPrompt = '';

  $('year').textContent = new Date().getFullYear();
  promptInput.addEventListener('input', () => $('char-count').textContent = `${promptInput.value.length} / 1200`);
  $('clear-prompt').addEventListener('click', () => { promptInput.value = ''; promptInput.dispatchEvent(new Event('input')); promptInput.focus(); });
  document.querySelectorAll('.suggestion').forEach(button => button.addEventListener('click', () => {
    promptInput.value = button.dataset.prompt || '';
    promptInput.dispatchEvent(new Event('input'));
    promptInput.focus();
  }));

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('error', isError);
  }
  function setBusy(busy) {
    generateButton.disabled = busy;
    generateLabel.textContent = busy ? 'Génération en cours…' : 'Générer une image';
  }
  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('Le stockage local n’est pas disponible sur ce navigateur.'));
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Impossible d’ouvrir la galerie.'));
    });
  }
  async function storeImage(record) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
    });
  }
  async function getImages() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result.sort((a,b) => b.createdAt - a.createdAt));
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
    });
  }
  async function deleteImage(id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
    });
  }
  async function clearImages() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
    });
  }
  function makeGalleryCard(record) {
    const card = document.createElement('article');
    card.className = 'gallery-card';
    const image = document.createElement('img');
    image.src = record.dataUrl;
    image.alt = record.prompt || 'Image créée avec FLUX-IA';
    image.loading = 'lazy';
    const footer = document.createElement('div');
    footer.className = 'gallery-card-footer';
    const caption = document.createElement('span');
    caption.textContent = record.prompt;
    caption.title = record.prompt;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Supprimer';
    remove.addEventListener('click', async () => {
      try { await deleteImage(record.id); await renderGallery(); }
      catch { setStatus('Impossible de supprimer cette image.', true); }
    });
    footer.append(caption, remove);
    card.append(image, footer);
    return card;
  }
  async function renderGallery() {
    const grid = $('gallery-grid');
    grid.replaceChildren();
    try {
      const images = await getImages();
      $('clear-gallery').hidden = images.length === 0;
      if (!images.length) {
        const empty = document.createElement('div');
        empty.id = 'gallery-empty'; empty.className = 'gallery-empty';
        empty.innerHTML = '<span>▧</span><strong>Ta galerie est encore vide</strong><p>Génère une image puis ajoute-la à ta galerie pour la retrouver ici.</p>';
        grid.append(empty); return;
      }
      images.forEach(record => grid.append(makeGalleryCard(record)));
    } catch (error) {
      const empty = document.createElement('div'); empty.className = 'gallery-empty';
      empty.textContent = 'La galerie locale est indisponible sur ce navigateur.';
      grid.append(empty);
    }
  }

  generateButton.addEventListener('click', async () => {
    const prompt = promptInput.value.trim();
    if (!prompt) { setStatus('Écris une description avant de lancer la génération.', true); promptInput.focus(); return; }
    currentImage = ''; currentPrompt = prompt;
    resultPanel.hidden = false;
    resultImage.hidden = true;
    $('result-placeholder').hidden = false;
    $('download').disabled = true;
    $('save-gallery').disabled = true;
    setBusy(true); 
    setStatus('FLUX-IA prépare ton image. Cela peut prendre un moment…');
   
    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt })
      });

      if (!response.ok) {
        let detail = `Erreur HTTP ${response.status}`;
        try {
          const data = await response.json();
          detail = data.error || detail;
        } catch {}
        throw new Error(detail);
      }

      const blob = await response.blob();

      if (!blob.size || !blob.type.startsWith('image/')) {
        throw new Error('La passerelle Cloudflare n’a pas renvoyé une image.');
      }

      currentImage = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Impossible de lire l’image reçue.'));
        reader.readAsDataURL(blob);
      });

      resultImage.src = currentImage;
      resultImage.hidden = false;
      $('result-placeholder').hidden = true;
      $('download').disabled = false;
      $('save-gallery').disabled = false;
      setStatus('Image créée avec succès !');
      resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });

    } catch (error) {
      console.error('FLUX-IA generation error:', error);
      setStatus(error.message || 'Erreur de connexion à la passerelle.', true);
    } finally {
      setBusy(false);
    }

      
  });

  $('download').addEventListener('click', () => {
    if (!currentImage) return;
    const link = document.createElement('a');
    link.href = currentImage; link.download = `flux-ia-${Date.now()}.png`;
    document.body.append(link); link.click(); link.remove();
  });
  $('save-gallery').addEventListener('click', async () => {
    if (!currentImage) return;
    try {
      await storeImage({ id: `${Date.now()}-${Math.random().toString(16).slice(2)}`, dataUrl: currentImage, prompt: currentPrompt, createdAt: Date.now() });
      await renderGallery();
      setStatus('Image ajoutée à ta galerie sur cet appareil.');
    } catch (error) {
      setStatus(error.message || 'Impossible d’enregistrer cette image. Vérifie l’espace disponible.', true);
    }
  });
  $('clear-gallery').addEventListener('click', async () => {
    if (!window.confirm('Supprimer toutes les images enregistrées dans cette galerie sur cet appareil ?')) return;
    try { await clearImages(); await renderGallery(); setStatus('Galerie vidée.'); }
    catch { setStatus('Impossible de vider la galerie.', true); }
  });

  renderGallery();
  //window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Service worker non enregistré:', error)));
  
// =====================================
// FLUX-IA : GÉNÉRATION VIDÉO WAN 2.2
// =====================================

const VIDEO_API = "https://flux-ia-server.onrender.com";

const videoImage = document.getElementById("video-image");
const videoPrompt = document.getElementById("video-prompt");
const generateVideoBtn = document.getElementById("generate-video");
const videoStatus = document.getElementById("video-status");
const videoResultPanel = document.getElementById("video-result-panel");
const videoResult = document.getElementById("video-result");

if (
  videoImage &&
  videoPrompt &&
  generateVideoBtn &&
  videoStatus &&
  videoResultPanel &&
  videoResult
) {
  async function waitForVideo(jobId) {
    const maxAttempts = 600;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 4000));

      const response = await fetch(
        `${VIDEO_API}/api/video/status/${encodeURIComponent(jobId)}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Erreur pendant la vérification.");
      }

      videoStatus.textContent = data.message || "Vidéo en cours de création...";

      if (data.status === "error") {
        throw new Error(data.error || data.message || "La génération a échoué.");
      }

      if (
        data.status === "complete" ||
        data.status === "completed" ||
        data.videoReady === true
      ) {
        videoResult.src =
          `${VIDEO_API}/api/video/file/${encodeURIComponent(jobId)}`;

        videoResultPanel.hidden = false;
        videoStatus.textContent = "Vidéo terminée ! 🎉";
        return;
      }
    }

    throw new Error("La génération prend trop de temps. Réessaie plus tard.");
  }

  generateVideoBtn.addEventListener("click", async () => {
    const file = videoImage.files[0];
    const prompt = videoPrompt.value.trim();

    if (!file) {
      videoStatus.textContent = "Choisis d'abord une image.";
      return;
    }

    if (!file.type.startsWith("image/")) {
      videoStatus.textContent = "Le fichier choisi doit être une image.";
      return;
    }

    if (file.size > 14 * 1024 * 1024) {
      videoStatus.textContent =
        "Image trop lourde. Choisis une image de moins de 14 Mo.";
      return;
    }

    if (!prompt) {
      videoStatus.textContent = "Décris le mouvement souhaité.";
      return;
    }

    generateVideoBtn.disabled = true;
    videoResultPanel.hidden = true;
    videoResult.removeAttribute("src");
    videoStatus.textContent = "Préparation de ton image...";

    try {
      const imageBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Impossible de lire l'image."));

        reader.readAsDataURL(file);
      });

      videoStatus.textContent = "Envoi de la demande à Wan 2.2...";

      const response = await fetch(`${VIDEO_API}/api/video/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          imageBase64,
          prompt
        })
      });

      const data = await response.json();

      if (!response.ok || !data.jobId) {
        throw new Error(data.error || "Impossible de démarrer la génération.");
      }

      videoStatus.textContent = data.message || "Génération lancée...";

      await waitForVideo(data.jobId);

    } catch (error) {
      console.error("Erreur vidéo :", error);
      videoStatus.textContent = "Erreur : " + error.message;
    } finally {
      generateVideoBtn.disabled = false;
    }
  });
}

  
})();
