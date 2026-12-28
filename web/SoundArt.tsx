export function SoundArt() {
  return <svg className="soundArt" viewBox="0 0 310 96" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="tide">
      <stop stopColor="#aa79ff" stopOpacity="0" />
      <stop offset=".23" stopColor="#9f75fe" />
      <stop offset=".5" stopColor="#e4d7ff" />
      <stop offset=".76" stopColor="#8f89ff" />
      <stop offset="1" stopColor="#8a7fff" stopOpacity="0" />
    </linearGradient></defs>
    {Array.from({ length: 34 }, (_, i) => <path key={i} fill="none" stroke="url(#tide)" strokeWidth=".85" opacity={0.28 + i * 0.009}
      d={`M0 ${51 - i * 0.35} C60 ${42 + i * 0.82},68 ${118 - i * 3.35},117 ${47 - i * 0.77} S175 ${39 + i * 2.7},212 ${62 - i * 1.1} S268 ${13 + i * 2.2},310 49`} />)}
  </svg>;
}
