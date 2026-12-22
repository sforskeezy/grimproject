// The build fills this in with a short fingerprint of every image. The address
// changes with the picture, so a browser can't pair an old one with a new layout.
declare const ART:Record<string,string>
export const art=(path:string)=>typeof ART!=='undefined'&&ART[path]?path+'?v='+ART[path]:path
