/** Hand-drawn set on a 24 px grid: 1.75 px stroke, square joins, open shapes. */
const PATHS = {
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.4 15.4 20.5 20.5',
  plus: 'M12 4.5v15M4.5 12h15',
  minus: 'M4.5 12h15',
  close: 'M5.5 5.5l13 13M18.5 5.5l-13 13',
  layers: 'M12 3.5 21 8.5 12 13.5 3 8.5zM3.5 12.5 12 17.2l8.5-4.7M3.5 16.3 12 21l8.5-4.7',
  ruler: 'M3 15.5 15.5 3 21 8.5 8.5 21zM7 11.5l2.2 2.2M10 8.5l3 3M13 5.5l2.2 2.2',
  area: 'M4.5 7.5 15 4l5 9.5-8 6.5-7.5-4zM4.5 7.5h0M15 4h0M20 13.5h0M12 20h0M4.5 16h0',
  locate: 'M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  copy: 'M9 9h11v11H9zM5.5 15H4V4h11v1.5',
  check: 'M4.5 12.5 10 18 19.5 6.5',
  external: 'M10 5H5v14h14v-5M13.5 4.5h6v6M19 5l-8.5 8.5',
  download: 'M12 4v11.5M7 11l5 5 5-5M4.5 20h15',
  upload: 'M12 16V4.5M7 9l5-5 5 5M4.5 20h15',
  chevron: 'M6 9.5l6 6 6-6',
  retry: 'M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 3.5v5h-5',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 11v5.5M12 7.6v.2',
  warning: 'M12 4 21.5 20h-19zM12 10v5M12 17.3v.2',
  orbit:
    'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M20 6.5c2 2.2-.2 6.5-5 9.5s-9.5 3.7-11.2 1.7C2 15.5 4 11.5 8.5 8.3',
  walk: 'M13 3.5a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2M8 11.5l3.5-3 3 1.5 1.5 3 3 1M11.5 9l-.5 5.5 3.5 3 .5 3.5M11 14.5 9.5 18l-3 2.5',
  fly: 'M3.5 13 20.5 4l-5 16-4-6zM11.5 14l9-10',
  profile: 'M3.5 19.5h17M3.5 16l4.5-5 3.5 3 5-8 4 6',
  pick: 'M12 21s6.5-6.2 6.5-11a6.5 6.5 0 0 0-13 0c0 4.8 6.5 11 6.5 11M12 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5',
  table: 'M4 4.5h16v15H4zM4 9.5h16M4 14.5h16M10 9.5v10',
  image: 'M4 4.5h16v15H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 7.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4',
  note: 'M5 3.5h14v17H5zM8.5 8h7M8.5 12h7M8.5 16h4',
  share: 'M12 15V3.5M7.5 8 12 3.5 16.5 8M6 12H4.5v8.5h15V12H18',
  route: 'M6 21V12.5a3 3 0 0 1 3-3h9.5M14 5l4.5 4.5L14 14',
  undo: 'M8.5 5 4 9.5 8.5 14M4.5 9.5H14a5 5 0 0 1 0 10H9',
  stop: 'M6.5 6.5h11v11h-11z',
  reset: 'M4 4v6h6M4.5 10a8 8 0 1 1-.4 4.5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
