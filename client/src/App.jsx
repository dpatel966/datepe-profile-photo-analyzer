import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Aperture, ArrowDown, ArrowRight, BadgeCheck, Check, CheckCircle2, ChevronDown,
  CircleHelp, Download, Eye, Focus, ImagePlus, Info, Lightbulb, LoaderCircle,
  LockKeyhole, MessageCircle, MoreHorizontal, ScanFace, ShieldCheck, Sparkles,
  Sun, Trash2, Upload, X, Zap,
} from 'lucide-react';

const MAX_PHOTOS = 3;
const MAX_SIZE = 8 * 1024 * 1024;
const MAX_TOTAL_SIZE = 12 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

const criteria = [
  { key: 'faceVisibility', label: 'Face visibility', Icon: ScanFace, copy: 'Clarity and visibility' },
  { key: 'lighting', label: 'Lighting', Icon: Sun, copy: 'Exposure and softness' },
  { key: 'expression', label: 'Expression', Icon: MessageCircle, copy: 'A clear, natural expression' },
  { key: 'framing', label: 'Framing', Icon: Focus, copy: 'Crop, angle and distance' },
  { key: 'background', label: 'Background', Icon: Aperture, copy: 'Distractions and contrast' },
  { key: 'resolution', label: 'Resolution', Icon: Zap, copy: 'Sharpness and image size' },
];

const weights = { faceVisibility: 25, lighting: 20, expression: 20, framing: 15, background: 10, resolution: 10 };

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function App() {
  const [photos, setPhotos] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [apiState, setApiState] = useState('checking');
  const [activePhoto, setActivePhoto] = useState(0);
  const [analysisElapsedSeconds, setAnalysisElapsedSeconds] = useState(0);
  const fileInput = useRef(null);
  const resultsRef = useRef(null);
  const analysisLockRef = useRef(false);
  const analysisStartedAtRef = useRef(0);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  useEffect(() => {
    let stopped = false;
    let retryTimer;
    const checkHealth = async () => {
      try {
        const response = await fetch('/api/health');
        if (!response.ok) throw new Error('API unavailable');
        const health = await response.json();
        if (stopped) return;
        setApiState(health.geminiConfigured ? 'ready' : 'missing-key');
        retryTimer = window.setTimeout(checkHealth, health.geminiConfigured ? 30000 : 5000);
      } catch {
        if (stopped) return;
        setApiState('offline');
        retryTimer = window.setTimeout(checkHealth, 2000);
      }
    };
    checkHealth();
    return () => { stopped = true; window.clearTimeout(retryTimer); };
  }, []);

  useEffect(() => () => photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.preview)), []);

  useEffect(() => {
    if (!isLoading) return undefined;
    const timer = window.setInterval(() => {
      setAnalysisElapsedSeconds(Math.floor((performance.now() - analysisStartedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isLoading]);

  const addFiles = useCallback((incoming) => {
    if (isLoading || analysisLockRef.current) return;
    setError('');
    setResult(null);
    const candidates = Array.from(incoming || []);
    if (candidates.length === 0) return;
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setError('You can compare up to three photos. Remove one to add another.');
      return;
    }
    if (candidates.length > remaining) setError(`Only ${remaining} more photo${remaining === 1 ? '' : 's'} can be added. We kept the first ${remaining}.`);
    let totalSize = photos.reduce((total, photo) => total + photo.file.size, 0);
    const accepted = candidates.slice(0, remaining).filter((file) => {
      if (!ACCEPTED.includes(file.type)) {
        setError(`${file.name || 'That file'} is not a JPEG, PNG, or WebP image.`);
        return false;
      }
      if (file.size > MAX_SIZE) {
        setError(`${file.name || 'That image'} is larger than the 8 MB limit.`);
        return false;
      }
      if (file.size === 0) {
        setError('That file is empty. Choose another image.');
        return false;
      }
      if (totalSize + file.size > MAX_TOTAL_SIZE) {
        setError('Together, your photos must be 12 MB or smaller. Remove a photo or choose a smaller image.');
        return false;
      }
      totalSize += file.size;
      return true;
    });
    if (!accepted.length) return;
    setPhotos((current) => [
      ...current,
      ...accepted.map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) })),
    ]);
  }, [photos.length, isLoading]);

  const removePhoto = (id) => {
    const match = photos.find((photo) => photo.id === id);
    if (match) URL.revokeObjectURL(match.preview);
    setPhotos((current) => current.filter((photo) => photo.id !== id));
    setResult(null);
    setError('');
  };

  const analyze = async () => {
    if (!photos.length || analysisLockRef.current) return;
    analysisLockRef.current = true;
    analysisStartedAtRef.current = performance.now();
    setAnalysisElapsedSeconds(0);
    setIsLoading(true);
    setError('');
    setResult(null);
    const body = new FormData();
    photos.forEach((photo) => body.append('photos', photo.file));
    const controller = new AbortController();
    const requestTimeout = window.setTimeout(() => controller.abort(), 31_000);
    try {
      const response = await fetch('/api/analyze', { method: 'POST', body, signal: controller.signal });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error?.message || 'The analysis could not be completed. Please try again.');
      const withPreviews = {
        ...payload,
        ranking: payload.ranking.map((photo) => ({ ...photo, preview: photos[photo.photoIndex - 1]?.preview })),
        photos: payload.photos.map((photo) => ({ ...photo, preview: photos[photo.photoIndex - 1]?.preview })),
      };
      setResult(withPreviews);
      setActivePhoto(0);
      window.setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (requestError) {
      setError(controller.signal.aborted
        ? 'Photo analysis exceeded the 30-second limit. Please try again later.'
        : requestError.message || 'We could not reach the analysis service. Check that the API server is running.');
    } finally {
      window.clearTimeout(requestTimeout);
      analysisLockRef.current = false;
      setIsLoading(false);
    }
  };

  const downloadReport = () => {
    if (!result) return;
    const report = {
      title: 'DatePe Profile Photo Analysis',
      generatedAt: result.generatedAt,
      model: result.model,
      scoreMethod: {
        finalScore: 'Weighted average calculated by the server in JavaScript. Gemini does not choose the final score.',
        weights: { faceVisibility: '25%', lighting: '20%', expression: '20%', framing: '15%', background: '10%', resolution: '10%' },
        resolutionScore: 'Calculated by the server from decoded image dimensions.',
      },
      ranking: result.ranking.map(({ preview, ...photo }) => photo),
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `datepe-photo-report-${new Date(result.generatedAt).toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const highlighted = useMemo(() => result?.photos[activePhoto], [result, activePhoto]);
  const canAnalyze = photos.length > 0 && !isLoading && apiState === 'ready';

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="DatePe home">
          <span className="brand-mark"><HeartMark /></span>
          <span className="brand-name">datepe<span className="brand-period">.</span></span>
        </a>
        <nav className="top-nav" aria-label="Main navigation">
          <a className="nav-active" href="#analyzer">Photo analyzer</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <div className="header-meta"><ShieldCheck size={15} strokeWidth={1.8} /> No photo storage</div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> A little more you, at first glance</div>
          <h1>Your profile photo,<br /><span>with a clearer</span> first impression.</h1>
          <p>Thoughtful feedback on the details that help your photo feel like you. Add one, or compare your top three.</p>
          <div className="hero-points">
            <span><Check size={15} /> Photo presentation only</span>
            <span><Check size={15} /> Private by design</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
          <div className="art-sun" />
          <div className="art-frame"><div className="art-sky" /><div className="art-horizon" /><div className="art-hill hill-back" /><div className="art-hill hill-front" /><div className="art-person"><div className="person-head" /><div className="person-body" /><div className="person-leg person-leg-left" /><div className="person-leg person-leg-right" /><div className="person-arm" /></div><div className="art-sparkle sparkle-a">✳</div><div className="art-sparkle sparkle-b">✦</div></div>
          <div className="art-caption"><Sparkles size={14} /> a moment worth sharing</div>
          <div className="art-note note-top"><span className="note-icon"><Sun size={15} /></span> Soft afternoon light</div>
          <div className="art-note note-bottom"><span className="note-icon note-icon-green"><Focus size={15} /></span> A little room to breathe</div>
        </div>
      </section>

      <section className="analyzer-layout" id="analyzer">
        <div className="analyzer-main">
          <div className="section-kicker"><span>01</span> YOUR PHOTO LINEUP</div>
          <div className="section-heading-row">
            <div><h2>Let’s find your frame.</h2><p>Choose a photo that feels like you on a good day.</p></div>
            <span className="count-pill">{photos.length} <span>/ 3 photos</span></span>
          </div>

          <div
            className={`dropzone ${isDragging ? 'dropzone-active' : ''} ${photos.length ? 'dropzone-compact' : ''}`}
            onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setIsDragging(false); }}
            onDrop={(event) => { event.preventDefault(); setIsDragging(false); addFiles(event.dataTransfer.files); }}
            role="region"
            aria-label="Upload photos by dragging and dropping"
          >
            <input
              ref={fileInput}
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={isLoading || photos.length >= MAX_PHOTOS}
              onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }}
              aria-label="Choose photos to analyze"
            />
            <div className="upload-symbol"><ImagePlus size={20} strokeWidth={1.8} /></div>
            <div className="drop-copy">
              <strong>{photos.length ? 'Add another photo' : 'Drop your photo here'}</strong>
              <span>or choose a photo from your device</span>
            </div>
            <button className="button button-secondary upload-button" type="button" onClick={() => fileInput.current?.click()} disabled={isLoading || photos.length >= MAX_PHOTOS}>
              <Upload size={15} /> Choose photo
            </button>
            <div className="upload-footnote">JPEG, PNG or WebP <span>·</span> 8 MB each · 12 MB total</div>
          </div>

          {photos.length > 0 && <div className="photo-grid" aria-label="Selected photos">
            {photos.map((photo, index) => (
              <article className="photo-card" key={photo.id}>
                <div className="photo-preview-wrap"><img src={photo.preview} alt={`Selected photo ${index + 1}`} className="photo-preview" />
                  <span className="photo-number">0{index + 1}</span>
                  <button className="remove-photo" type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => removePhoto(photo.id)} disabled={isLoading}><X size={15} /></button>
                </div>
                <div className="photo-meta"><div><strong>Photo {index + 1}</strong><span>{formatSize(photo.file.size)}</span></div><CheckCircle2 size={16} className="photo-check" /></div>
              </article>
            ))}
            {photos.length < 3 && <button className="add-card" type="button" onClick={() => fileInput.current?.click()} disabled={isLoading}><span><ImagePlus size={18} /></span><strong>Add another</strong><small>{3 - photos.length} spot{photos.length === 2 ? '' : 's'} left</small></button>}
          </div>}

          <div className="analysis-actions">
            <button className="button button-primary" type="button" onClick={analyze} disabled={!canAnalyze}>
              {isLoading ? <><LoaderCircle className="spin" size={17} /> Taking a closer look…</> : <>Analyze {photos.length > 1 ? 'these photos' : 'my photo'} <ArrowRight size={16} /></>}
            </button>
            {photos.length > 0 && <span className="under-button-copy">{photos.length > 1 ? `We’ll rank all ${photos.length} photos from best to worst.` : 'A clear, kind perspective in a few seconds.'}</span>}
          </div>

          {apiState === 'missing-key' && <div className="setup-note"><Info size={16} /><span><strong>One quick setup step.</strong> Add your Gemini API key to <code>server/.env</code> to enable photo analysis. See the README.</span></div>}
          {apiState === 'offline' && <div className="setup-note"><Info size={16} /><span><strong>Analysis server isn’t connected.</strong> Start the project with <code>npm run dev</code>.</span></div>}
          {error && <div className="error-banner" role="alert"><CircleHelp size={17} /><span>{error}</span><button type="button" aria-label="Dismiss message" onClick={() => setError('')}><X size={15} /></button></div>}
        </div>

        <aside className="criteria-panel" id="how-it-works">
          <div className="panel-topline"><span className="panel-icon"><Eye size={17} /></span><span>THE PHOTO, NOT THE PERSON</span><MoreHorizontal size={17} className="panel-more" /></div>
          <h3>What makes a photo<br />feel easy to meet?</h3>
          <p>Six small details, considered together. The score reflects picture-making choices, never attractiveness.</p>
          <div className="criteria-list">
            {criteria.map(({ key, label, Icon, copy }) => <div className="criteria-row" key={key}><span className="criteria-icon"><Icon size={16} strokeWidth={1.8} /></span><div><strong>{label}</strong><span>{copy}</span></div><span className="criterion-weight">{weights[key]}%</span></div>)}
          </div>
          <div className="panel-footer"><LockKeyhole size={14} /><span>Sent to Gemini for this review; the app does not save your uploads.</span></div>
        </aside>
      </section>

      {isLoading && <div className="loading-strip" role="status"><span className="loading-orbit"><Sparkles size={17} /></span><div><strong>Looking at the little things…</strong><span>Reviewing {photos.length} photo{photos.length === 1 ? '' : 's'} with Gemini · {analysisElapsedSeconds}s elapsed. Timing varies with provider load.</span></div><div className="loading-dots"><i /><i /><i /></div></div>}

      {result && <section className="results-section" ref={resultsRef} aria-live="polite">
        <div className="results-heading">
          <div><div className="section-kicker"><span>02</span> YOUR PHOTO NOTES</div><h2>A clearer look at your first impression.</h2><p>Thoughtful feedback, based on the photo itself.</p></div>
          <button className="button button-report" type="button" onClick={downloadReport}><Download size={16} /> Download report</button>
        </div>
        <div className="result-layout">
          <div className="rank-column">
            <div className="rank-heading"><div><span className="small-label">YOUR LINEUP</span><strong>{result.ranking.length === 1 ? 'Photo review' : 'Best first impression'}</strong></div><span className="sort-label">RANKED <ArrowDown size={12} /></span></div>
            {result.ranking.map((photo) => <button type="button" key={photo.photoIndex} className={`rank-card ${highlighted?.photoIndex === photo.photoIndex ? 'rank-card-active' : ''}`} onClick={() => setActivePhoto(photo.photoIndex - 1)}>
              <img src={photo.preview} alt="" />
              <span className={`rank-badge ${photo.rank === 1 ? 'rank-badge-top' : ''}`}>{photo.rank === 1 ? '01 · TOP PICK' : `0${photo.rank} · PHOTO`}</span>
              <div className="rank-card-info"><span>Photo {photo.photoIndex}</span><span className="rank-mini-score">{photo.score.toFixed(1)}<small>/10</small></span></div>
              <span className="rank-verdict">{photo.verdict}</span>
            </button>)}
            <div className="formula-note"><Info size={14} /><span>Server-calculated weighted score. Resolution uses actual image dimensions.</span></div>
          </div>

          {highlighted && <article className="detail-card">
            <div className="detail-top">
              <div className="score-ring" style={{ '--score': `${highlighted.score * 10}%` }}><div className="score-inner"><strong>{highlighted.score.toFixed(1)}</strong><span>OUT OF 10</span></div></div>
              <div className="verdict-wrap"><span className="verdict-overline"><BadgeCheck size={14} /> PHOTO {highlighted.photoIndex} REVIEW</span><h3>{highlighted.verdict}</h3><p>A thoughtful look at how this picture comes across.</p></div>
              <div className="detail-thumb"><img src={highlighted.preview} alt={`Photo ${highlighted.photoIndex}`} /></div>
            </div>

            <div className="breakdown-title"><span className="small-label">THE DETAILS</span><span>WEIGHTED BY IMPORTANCE</span></div>
            <div className="breakdown-list">{criteria.map(({ key, label, Icon }) => {
              const item = highlighted.categories[key];
              return <div className="breakdown-row" key={key}>
                <span className="breakdown-icon"><Icon size={15} /></span>
                <div className="breakdown-main"><div className="breakdown-label"><strong>{label}</strong><span>{item.score.toFixed(1)} <small>/ 10</small></span></div><div className="progress-track"><span style={{ width: `${item.score * 10}%` }} /></div><p>{item.observation}</p></div>
                <span className="breakdown-weight">{Math.round(item.weight * 100)}%</span>
              </div>;
            })}</div>

            <div className="clarity-note"><span><Eye size={14} /></span><div><strong>Image clarity <em>NOT WEIGHTED</em></strong><p>{highlighted.clarityObservation}</p></div></div>

            <div className="notes-grid">
              <NotesList title="What’s working" icon={<CheckCircle2 size={15} />} items={highlighted.strengths} tone="good" />
              <NotesList title="Room to improve" icon={<Info size={15} />} items={highlighted.weaknesses} tone="soft" />
            </div>
            {highlighted.reasons?.length > 0 && <div className="why-note"><span className="why-mark"><Eye size={15} /></span><div><strong>Why this score</strong><p>{highlighted.reasons.join(' ')}</p></div></div>}
            {highlighted.suggestions?.length > 0 && <div className="suggestion-box"><div className="suggestion-heading"><span><Lightbulb size={16} /></span><strong>A few easy next steps</strong></div><ul>{highlighted.suggestions.map((tip, index) => <li key={`${index}-${tip}`}><span>{String(index + 1).padStart(2, '0')}</span>{tip}</li>)}</ul></div>}
            <div className="result-footnote"><ShieldCheck size={14} /> Presentation feedback only. This tool does not assess attractiveness or demographic traits.</div>
          </article>}
        </div>
        <div className="model-disclosure"><span><Sparkles size={13} /> Powered by Gemini Vision · {result.model}</span><span>{new Date(result.generatedAt).toLocaleString()}</span></div>
      </section>}

      <footer className="footer"><span>datepe<span className="brand-period">.</span> <span className="footer-separator">/</span> A kinder first look</span><a href="#how-it-works">Our scoring, explained <ChevronDown size={13} /></a></footer>
    </main>
  );
}

function NotesList({ title, icon, items, tone }) {
  return <div className={`notes-list notes-${tone}`}><strong>{icon}{title}</strong>{items?.length ? <ul>{items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : <p>No specific notes for this photo.</p>}</div>;
}

function HeartMark() {
  return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 26.4 5.2 16.1C-.2 10.8 7.4 2.6 13.2 7.7L16 10l2.8-2.3c5.8-5.1 13.4 3.1 8 8.4L16 26.4Z" fill="currentColor"/><path d="M9.6 14.3c1.5 2.4 3.1 3.9 5 4.6" stroke="#f6f5f1" strokeWidth="1.8" strokeLinecap="round"/></svg>;
}

export default App;
