import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { homeFor } from '../auth.jsx';

const artwork = import.meta.glob('../assets/landing/hero/*.jpg', {
  eager: true,
  import: 'default',
  query: '?url',
});

const scenes = [
  ['icu-bed', 'Electric ICU bed in a hospital ward', '60%'],
  ['patient-monitor', 'Multiparameter patient monitor beside a hospital bed', '50%'],
  ['infusion-pump', 'Volumetric infusion pump mounted on an IV pole', '49%'],
  ['transfer-stretcher', 'Patient transfer stretcher trolley with a wheeled frame', '65%'],
  ['ot-table', 'Adjustable operating theatre table', '61%'],
  ['bedside-locker', 'Hospital bedside locker with drawers', '54%'],
].map(([id, description, focalPoint]) => ({
  id,
  description,
  focalPoint,
  photo: artwork[`../assets/landing/hero/${id}-photo.jpg`],
  sketch: artwork[`../assets/landing/hero/${id}-sketch.jpg`],
}));

const storageKey = 'hospibazaar.landing.lastScene';
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function selectScene() {
  let previous;
  try {
    previous = window.localStorage.getItem(storageKey);
  } catch {
    // The hero also works when browser storage is unavailable.
  }
  const candidates = scenes.filter(({ id }) => id !== previous);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

async function prepareLayer(event, setStatus) {
  try {
    await event.currentTarget.decode();
    setStatus('ready');
  } catch {
    setStatus('failed');
  }
}

export default function LandingHero({ user }) {
  const [scene] = useState(selectScene);
  const [photo, setPhoto] = useState('loading');
  const [sketch, setSketch] = useState('loading');
  const [motion, setMotion] = useState(() => (
    !window.matchMedia(reducedMotionQuery).matches && CSS.supports('clip-path', 'inset(0 100% 0 0)')
      ? 'pending'
      : 'disabled'
  ));

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, scene.id);
    } catch {
      // Selection can continue without remembering the last scene.
    }
  }, [scene.id]);

  useEffect(() => {
    const preference = window.matchMedia(reducedMotionQuery);
    function disableMotion(event) {
      if (event.matches) setMotion('disabled');
    }
    preference.addEventListener('change', disableMotion);
    return () => preference.removeEventListener('change', disableMotion);
  }, []);

  const showSketch = motion === 'pending' || (motion === 'disabled' && (photo === 'failed' || sketch === 'ready'));
  const reveal = motion === 'pending' && photo === 'ready' && sketch === 'ready';
  const showPhoto = photo === 'ready' && (motion !== 'pending' || sketch === 'failed' || reveal);
  const hasArtwork = showPhoto || (showSketch && sketch === 'ready');

  return (
    <section
      className="hb-landing-hero"
      aria-labelledby="hb-landing-title"
      style={{ '--hb-hero-focal-point': scene.focalPoint }}
    >
      <div
        className={`hb-landing-hero__art${reveal ? ' hb-landing-hero__art--revealing' : ''}`}
        role={hasArtwork ? 'img' : undefined}
        aria-label={hasArtwork ? scene.description : undefined}
        aria-hidden={hasArtwork ? undefined : true}
      >
        {showSketch && (
          <img
            className="hb-landing-hero__layer"
            src={scene.sketch}
            alt=""
            hidden={sketch !== 'ready'}
            onLoad={(event) => prepareLayer(event, setSketch)}
            onError={() => setSketch('failed')}
          />
        )}
        <img
          className="hb-landing-hero__layer hb-landing-hero__photo"
          src={scene.photo}
          alt=""
          fetchPriority="high"
          hidden={!showPhoto}
          onLoad={(event) => prepareLayer(event, setPhoto)}
          onError={() => setPhoto('failed')}
          onAnimationEnd={() => setMotion((state) => state === 'pending' ? 'complete' : state)}
        />
        {reveal && <span className="hb-landing-hero__line" aria-hidden="true" />}
      </div>
      <div className="hb-landing-hero__copy">
        <h1 id="hb-landing-title">Equip your hospital, room by room.</h1>
        <p>Find hospital furniture and medical equipment, compare supplier quotes and plan your next purchase.</p>
        <div className="hb-landing-hero__actions">
          <Link to="/marketplace" className="btn">Browse products</Link>
          <Link to={user ? homeFor(user) : '/register/supplier'} className="hb-landing-hero__secondary">
            {user ? 'Open your workspace' : 'Sell on HospiBazaar'}
          </Link>
        </div>
      </div>
    </section>
  );
}
