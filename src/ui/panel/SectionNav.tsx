import { useEffect, useRef } from 'react';
import { useI18n } from '../../i18n';
import { goToSection, usePanel, type SectionId } from './panelStore';

export function SectionNav({ sections }: { sections: readonly SectionId[] }) {
  const { t } = useI18n();
  // The combined view has fewer sections than the one of a single plot.
  const current = usePanel((s) => (sections.includes(s.current) ? s.current : sections[0]));
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = ref.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && link) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.clientWidth) / 2;
  }, [current]);

  // It takes one to three lines, and the headings must stop below it.
  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const observer = new ResizeObserver(() =>
      nav.parentElement?.style.setProperty('--nav-height', `${nav.offsetHeight}px`),
    );
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);

  return (
    <nav ref={ref} className="section-nav" aria-label={t('panel.sections')}>
      {sections.map((id) => (
        <a
          key={id}
          href={`#section-${id}`}
          aria-current={current === id ? 'true' : undefined}
          onClick={(e) => {
            e.preventDefault();
            goToSection(id);
          }}
        >
          {t(`section.${id}`)}
        </a>
      ))}
    </nav>
  );
}
