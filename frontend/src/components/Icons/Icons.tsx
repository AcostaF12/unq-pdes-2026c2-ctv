import type { SVGProps } from 'react'

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number
}

function Svg({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export function ChevronLeftIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M15 6l-6 6 6 6" />
    </Svg>
  )
}

export function ChevronRightIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M9 6l6 6-6 6" />
    </Svg>
  )
}

export function ChevronDownIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M6 9l6 6 6-6" />
    </Svg>
  )
}

export function ArrowUpIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </Svg>
  )
}

export function ArrowDownIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M12 5v14" />
      <path d="M6 13l6 6 6-6" />
    </Svg>
  )
}

export function SwapIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M7 16l-4-4 4-4" />
      <path d="M3 12h18" />
      <path d="M17 8l4 4-4 4" />
    </Svg>
  )
}

export function SearchIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </Svg>
  )
}

export function CloseIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </Svg>
  )
}

export function CheckIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} strokeWidth="2.3" {...rest}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  )
}

export function AlertIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} strokeWidth="2.2" {...rest}>
      <path d="M12 7v6" />
      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function InfoIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} strokeWidth="2.2" {...rest}>
      <circle cx="12" cy="8" r="0.8" fill="currentColor" stroke="none" />
      <path d="M12 12v5" />
    </Svg>
  )
}

export function SlidersIcon({ size = 15, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M4 7h10" />
      <path d="M18 7h2" />
      <circle cx="16" cy="7" r="2" />
      <path d="M4 17h4" />
      <path d="M12 17h8" />
      <circle cx="10" cy="17" r="2" />
    </Svg>
  )
}

export function StarIcon({ size = 12, filled = false, ...rest }: IconProps & { filled?: boolean }) {
  return (
    <Svg
      size={size}
      fill={filled ? 'currentColor' : 'none'}
      strokeWidth={filled ? '1.2' : '1.8'}
      {...rest}
    >
      <path d="M12 2.8l2.85 5.77 6.37.93-4.61 4.49 1.09 6.35L12 17.34l-5.7 3 1.09-6.35L2.78 9.5l6.37-.93L12 2.8z" />
    </Svg>
  )
}

export function SparklesIcon({ size = 15, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" />
    </Svg>
  )
}

export function PlayIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} fill="currentColor" stroke="none" {...rest}>
      <path d="M7 5.5v13l11-6.5-11-6.5z" />
    </Svg>
  )
}

export function PlusIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </Svg>
  )
}

export function ClipboardIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <rect x="6" y="5" width="12" height="15" rx="2" />
      <path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" />
    </Svg>
  )
}

export function CopyIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </Svg>
  )
}

export function TrashIcon({ size = 14, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M4 7h16" />
      <path d="M9 7V5h6v2" />
      <path d="M7 7l1 12h8l1-12" />
    </Svg>
  )
}

export function ArrowLeftIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </Svg>
  )
}

export function PlaneIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
    </Svg>
  )
}

export function MapPinIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M12 21s-6-5.4-6-10a6 6 0 1 1 12 0c0 4.6-6 10-6 10z" />
      <circle cx="12" cy="11" r="2.2" />
    </Svg>
  )
}

export function UserIcon({ size = 15, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 19.5c0-3.2 3.1-5.5 7-5.5s7 2.3 7 5.5" />
    </Svg>
  )
}

export function KeyIcon({ size = 15, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <circle cx="8" cy="14.5" r="3.5" />
      <path d="M10.8 12l8.2-8.2" />
      <path d="M16 7l2.5 2.5" />
      <path d="M13.5 9.5l2 2" />
    </Svg>
  )
}

export function LogOutIcon({ size = 15, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
      <path d="M15 8l4 4-4 4" />
      <path d="M19 12H9" />
    </Svg>
  )
}

export function CalendarIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
      <path d="M8 2.5v4" />
      <path d="M16 2.5v4" />
      <path d="M3 9.5h18" />
    </Svg>
  )
}

export function BuildingIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
      <path d="M16 10h2a2 2 0 0 1 2 2v9" />
      <path d="M2 21h20" />
      <path d="M8 7h2" />
      <path d="M12 7h2" />
      <path d="M8 11h2" />
      <path d="M12 11h2" />
      <path d="M9 21v-5h4v5" />
    </Svg>
  )
}

export function ClockIcon({ size = 15, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </Svg>
  )
}

export function ShieldCheckIcon({ size = 16, ...rest }: IconProps) {
  return (
    <Svg size={size} {...rest}>
      <path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </Svg>
  )
}
