export function LiquidGlassFilter() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed h-0 w-0 overflow-hidden"
    >
      <defs>
        <filter id="liquid-refraction" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.015 0.025"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="6"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        <filter id="liquid-theme-warp" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence
            id="liquid-theme-turbulence"
            type="fractalNoise"
            baseFrequency="0.011 0.016"
            numOctaves="2"
            seed="11"
            result="warpNoise"
          />
          <feDisplacementMap
            id="liquid-theme-displacement"
            in="SourceGraphic"
            in2="warpNoise"
            scale="0"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
