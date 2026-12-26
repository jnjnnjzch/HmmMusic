export function Artwork(){
  const bars=[4,7,15,22,13,10,24,32,40,24,11,18,34,45,37,14,10,22,15,9,14,7,4,8,21,11,4]
  return <svg className="art" viewBox="0 0 620 408" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="case" x2=".18" y2="1"><stop stopColor="#fffdf6"/><stop offset="1" stopColor="#ece8dc"/></linearGradient>
      <linearGradient id="keys" x2="0" y2="1"><stop stopColor="#c7c2b9"/><stop offset=".2" stopColor="#f8f7ee"/><stop offset="1" stopColor="#fefdf6"/></linearGradient>
      <linearGradient id="mic" x2="1" y2="0"><stop stopColor="#343331"/><stop offset=".3" stopColor="#64635c"/><stop offset=".55" stopColor="#373737"/><stop offset="1" stopColor="#21211f"/></linearGradient>
      <linearGradient id="head" x2="1" y2="0"><stop stopColor="#958e82"/><stop offset=".3" stopColor="#eeeae1"/><stop offset=".7" stopColor="#c9c4ba"/><stop offset="1" stopColor="#79756d"/></linearGradient>
      <pattern id="mesh" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0L4 4M0 4L4 0" stroke="#302d28" strokeWidth=".8"/></pattern>
      <pattern id="dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.25" fill="#615d54"/></pattern>
      <filter id="depth" x="-50%" y="-60%" width="200%" height="250%"><feDropShadow dx="0" dy="21" stdDeviation="15" floodColor="#714223" floodOpacity=".21"/></filter>
      <filter id="knob" x="-50%" y="-50%" width="220%" height="240%"><feDropShadow dx="1" dy="3" stdDeviation="1.7" floodOpacity=".35"/></filter>
    </defs>
    <circle cx="317" cy="203" r="177" fill="#f6c7a1"/>
    <g stroke="#fff5e9" strokeWidth="1" opacity=".93">{[130,138,146,154,162].map(r=><circle key={r} cx="317" cy="203" r={r}/>)}</g>
    <path d="M462 324 C568 392 650 193 557 202 C470 211 491 389 386 371 C304 357 323 314 188 316 Q39 343 31 264 Q26 218 97 199" stroke="#32302c" strokeWidth="9" strokeLinecap="round"/>
    <g transform="rotate(-11 277 202)" filter="url(#depth)">
      <rect x="69" y="97" width="385" height="211" rx="23" fill="#998d7b" stroke="#948d81"/>
      <rect x="69" y="88" width="385" height="211" rx="22" fill="url(#case)" stroke="#fffdf5" strokeWidth="2"/>
      <rect x="82" y="101" width="359" height="70" rx="12" fill="#343331"/>
      <rect x="94" y="111" width="114" height="50" rx="5" fill="#161e1c" stroke="#66645c"/>
      <g stroke="#f9a373" strokeWidth="2.4" strokeLinecap="round">{bars.map((d,i)=><path key={i} d={`M${101+i*3.85} ${136-d*.39}v${d*.78}`}/>)}</g>
      <g filter="url(#knob)">{[0,1,2].map(i=><g key={i} transform={`translate(${239+i*43} 136) rotate(${-25+i*35})`}>
        <circle r="16.8" fill="#161615"/><circle cy="-3" r="15" fill={i===2?'#f56b38':'#eceadd'}/>
        <path d="M0 -15v8" stroke="#332f29" strokeWidth="2.7" strokeLinecap="round"/>
      </g>)}</g>
      <rect x="356" y="115" width="70" height="42" rx="4" fill="url(#dots)"/>
      <rect x="82" y="184" width="359" height="100" rx="6" fill="#242322"/>
      {Array.from({length:15},(_,i)=><g key={i}>
        <rect x={85+i*23.6} y="187" width="22" height="95" rx="3" fill="#a8a397"/>
        <rect x={85+i*23.6} y="187" width="22" height="89" rx="3" fill="url(#keys)"/>
      </g>)}
      {[0,1,3,4,5,7,8,10,11,12].map(i=><g key={i} filter="url(#knob)">
        <rect x={100+i*23.6} y="185" width="15.5" height="59" rx="3" fill="#161614"/>
        <rect x={102+i*23.6} y="186" width="12" height="52" rx="2" fill="#343330"/>
      </g>)}
    </g>
    <g transform="translate(514 104) rotate(16)" filter="url(#depth)">
      <rect x="-11" y="200" width="22" height="39" rx="6" fill="url(#mic)"/>
      <path d="M-29 52 L-17 211 Q0 215 17 211 L29 52 Z" fill="url(#mic)"/>
      <path d="M-18 195Q0 199 18 195" stroke="#d3cabc" strokeWidth="3"/>
      <rect x="-7" y="100" width="14" height="38" rx="7" fill="#171716"/><rect x="-4" y="104" width="8" height="17" rx="4" fill="#ff7040"/>
      <rect x="-40" y="-16" width="80" height="91" rx="39" fill="url(#head)"/>
      <rect x="-40" y="-16" width="80" height="91" rx="39" fill="url(#mesh)"/>
      <rect x="-42" y="25" width="84" height="9" rx="4" fill="url(#head)" stroke="#575248" strokeWidth="1.2"/>
      <path d="M-29 69Q0 75 29 69" stroke="#ec6033" strokeWidth="8"/>
    </g>
    <g fill="#e6572d"><path d="M86 36Q88 58 107 59Q87 62 86 81Q84 62 65 59Q85 56 86 36"/><path d="M397 332Q399 348 415 350Q398 351 397 368Q396 351 379 350Q396 347 397 332"/></g>
  </svg>
}
