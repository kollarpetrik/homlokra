// Opcionális felvétel: az előlapi kamera a magyarázókat látja, a szó rákerül a képre.
// A videó csak a készülék memóriájában jön létre, sehová nem töltődik fel.
const W = 960;
const H = 540;

export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);

/** Ha a kamera nem válaszol időben, hibát dob, hogy a kör enélkül is elinduljon. */
export async function createRecorder(maxWait) {
  let late = false;
  const asked = navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true,
  });
  asked.then((s) => { if (late) s.getTracks().forEach((t) => t.stop()); }, () => {});
  const cam = await Promise.race([asked, new Promise((_, no) => {
    setTimeout(() => { late = true; no(new Error('camera timeout')); }, maxWait);
  })]);
  const video = document.createElement('video');
  Object.assign(video, { muted: true, playsInline: true, srcObject: cam });
  await video.play();

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const label = { text: '', phase: 'word', right: 1 };
  let raf = 0;

  const draw = () => {
    raf = requestAnimationFrame(draw);
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw) return;
    // Forgászárral az iOS állóképet ad fekve tartott telefonnál is: ilyenkor a képet állítjuk talpra.
    const turn = vh > vw ? (label.right >= 0 ? 1 : -1) : 0;
    const [fw, fh] = turn ? [vh, vw] : [vw, vh];
    const s = Math.max(W / fw, H / fh);
    g.save();
    g.translate(W / 2, H / 2);
    g.rotate((turn * Math.PI) / 2);
    g.drawImage(video, (-vw * s) / 2, (-vh * s) / 2, vw * s, vh * s);
    g.restore();
    if (!label.text) return;
    g.fillStyle = { correct: '#16C47F', pass: '#FF5A36' }[label.phase] ?? '#2B3FF2';
    g.fillRect(0, H - 92, W, 92);
    g.fillStyle = label.phase === 'word' ? '#fff' : '#17151C';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 52;
    do { g.font = `900 ${size}px ui-rounded, system-ui, sans-serif`; size -= 3; } while (size > 18 && g.measureText(label.text).width > W - 60);
    g.fillText(label.text, W / 2, H - 45);
  };
  draw();

  const out = canvas.captureStream(30);
  cam.getAudioTracks().forEach((t) => out.addTrack(t));
  const type = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(out, type ? { mimeType: type, videoBitsPerSecond: 3_500_000 } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const release = () => {
    cancelAnimationFrame(raf);
    cam.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  return {
    label(next) { Object.assign(label, next); },
    start() { if (rec.state === 'inactive') rec.start(1000); },
    pause(on) {
      if (on && rec.state === 'recording') rec.pause();
      else if (!on && rec.state === 'paused') rec.resume();
    },
    cancel() { if (rec.state !== 'inactive') rec.stop(); release(); },
    stop() {
      return new Promise((resolve) => {
        const done = () => {
          release();
          const mime = (rec.mimeType || type || 'video/mp4').split(';')[0];
          resolve(chunks.length ? new File(chunks, `homlokra-${Date.now()}.${mime.includes('mp4') ? 'mp4' : 'webm'}`, { type: mime }) : null);
        };
        if (rec.state === 'inactive') return done();
        rec.onstop = done;
        rec.stop();
      });
    },
  };
}
