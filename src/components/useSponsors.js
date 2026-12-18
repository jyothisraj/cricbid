import { useEffect, useState } from 'react';
import { getConfig } from '../services/api';

export default function useSponsors(eventCode) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const config = await getConfig();
      if (!config.apps_script_url || controller.signal.aborted) return;
      const url = new URL(config.apps_script_url);
      url.searchParams.set('action', 'publicSponsors');
      url.searchParams.set('eventCode', eventCode);
      const response = await fetch(url, { signal: controller.signal });
      const { sponsors } = await response.json();
      if (!Array.isArray(sponsors) || controller.signal.aborted) return;
      const shuffled = [...sponsors];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      setItems(shuffled);
    }
    load().catch(error => {
      if (!controller.signal.aborted) console.warn('Unable to load sponsors', error);
    });
    return () => controller.abort();
  }, [eventCode]);

  return items;
}
