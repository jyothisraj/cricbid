import React, { useLayoutEffect, useRef, useState } from 'react';
import useSponsors from './useSponsors';
import ImageWithFallback from './ImageWithFallback';
import './SponsorFooter.css';

export default function SponsorFooter({ eventCode }) {
  const items = useSponsors(eventCode);
  const [slots, setSlots] = useState(5);
  const footer = useRef(null);

  useLayoutEffect(() => {
    if (!items.length) return;
    const space = footer.current;
    const header = document.querySelector('nav.glass-header');
    const viewport = space.querySelector('.sponsor-window');
    function resize() {
      if (header) space.style.setProperty('--bar-height', header.getBoundingClientRect().height + 'px');
      const width = viewport.clientWidth;
      const capacity = Math.max(1, Math.min(5, Math.floor((width + 10) / 230)));
      space.style.setProperty('--tile-width', ((width + 10) / capacity - 10) + 'px');
      setSlots(capacity);
    }
    resize();
    const observer = new ResizeObserver(resize);
    if (header) observer.observe(header);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [items.length]);

  if (!items.length) return null;
  // Repeat complete sets so every sponsor gets equal time across the loop.
  const strip = Array(Math.ceil(slots / items.length)).fill(items).flat();
  return (
    <aside ref={footer} className="sponsor-space" aria-label="Tournament sponsors">
      <div className="sponsor-bar">
        <div className="public-page sponsor-inner">
          <div className="sponsor-window">
            <div className="sponsor-track"
              style={{ animationDuration: (strip.length * 20 / slots) + 's' }}>
              {[0, 1].map(copy => (
                <div className="sponsor-strip" key={copy} aria-hidden={copy === 1}>
                  {strip.map(({ fileId, title, description }, index) => (
                    <div className="sponsor-tile" key={fileId + '-' + index} aria-hidden={index >= items.length}>
                      <ImageWithFallback src={'https://lh3.googleusercontent.com/d/' + fileId}
                        driveId={fileId} alt={title || 'Tournament sponsor'} style={{ objectFit: 'contain', objectPosition: 'left center' }}
                        containerStyle={{ width: title || description ? '28%' : '100%', justifyContent: 'flex-start' }}
                        />
                      {(title || description) && <div className="sponsor-copy">
                        {title && <strong>{title}</strong>}
                        {description && <span>{description}</span>}
                      </div>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
