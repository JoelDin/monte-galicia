import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { markCurrent, type SectionId } from './panelStore';

interface Props {
  id: SectionId;
  children: ReactNode;
}

/** Its content (and therefore its requests) is not mounted until the section is about to be seen. */
export function Section({ id, children }: Props) {
  const { t } = useI18n();
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const root = element.closest('.panel-scroll');
    const near = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setSeen(true);
      },
      { root, rootMargin: '250px 0px' },
    );
    const current = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) markCurrent(id);
      },
      { root, rootMargin: '-25% 0px -65% 0px' },
    );
    near.observe(element);
    current.observe(element);
    return () => {
      near.disconnect();
      current.disconnect();
    };
  }, [id]);

  return (
    <section ref={ref} id={`section-${id}`} className="section" aria-labelledby={`title-${id}`}>
      {/* Until it loads, the title takes the focus: otherwise the Tab key would jump over the whole section. */}
      <h2 id={`title-${id}`} tabIndex={seen ? -1 : 0} onFocus={() => setSeen(true)}>
        {t(`section.${id}`)}
      </h2>
      {seen ? children : <div className="section-placeholder" />}
    </section>
  );
}
