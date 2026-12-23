import config from "#rules/config.ini";

export const regions = "ADAND AEARE AFAFG AGATG AIAIA ALALB AMARM AOAGO AQATA ARARG ASASM ATAUT AUAUS AWABW AXALA AZAZE BABIH BBBRB BDBGD BEBEL BFBFA BGBGR BHBHR BIBDI BJBEN BLBLM BMBMU BNBRN BOBOL BQBES BRBRA BSBHS BTBTN BVBVT BWBWA BYBLR BZBLZ CACAN CCCCK CDCOD CFCAF CGCOG CHCHE CICIV CKCOK CLCHL CMCMR CNCHN COCOL CRCRI CUCUB CVCPV CWCUW CXCXR CYCYP CZCZE DEDEU DJDJI DKDNK DMDMA DODOM DZDZA ECECU EEEST EGEGY EHESH ERERI ESESP ETETH FIFIN FJFJI FKFLK FMFSM FOFRO FRFRA GAGAB GBGBR GDGRD GEGEO GFGUF GGGGY GHGHA GIGIB GLGRL GMGMB GNGIN GPGLP GQGNQ GRGRC GSSGS GTGTM GUGUM GWGNB GYGUY HKHKG HMHMD HNHND HRHRV HTHTI HUHUN IDIDN IEIRL ILISR IMIMN ININD IOIOT IQIRQ IRIRN ISISL ITITA JEJEY JMJAM JOJOR JPJPN KEKEN KGKGZ KHKHM KIKIR KMCOM KNKNA KPPRK KRKOR KWKWT KYCYM KZKAZ LALAO LBLBN LCLCA LILIE LKLKA LRLBR LSLSO LTLTU LULUX LVLVA LYLBY MAMAR MCMCO MDMDA MEMNE MFMAF MGMDG MHMHL MKMKD MLMLI MMMMR MNMNG MOMAC MPMNP MQMTQ MRMRT MSMSR MTMLT MUMUS MVMDV MWMWI MXMEX MYMYS MZMOZ NANAM NCNCL NENER NFNFK NGNGA NINIC NLNLD NONOR NPNPL NRNRU NUNIU NZNZL OMOMN PAPAN PEPER PFPYF PGPNG PHPHL PKPAK PLPOL PMSPM PNPCN PRPRI PSPSE PTPRT PWPLW PYPRY QAQAT REREU ROROU RSSRB RURUS RWRWA SASAU SBSLB SCSYC SDSDN SESWE SGSGP SHSHN SISVN SJSJM SKSVK SLSLE SMSMR SNSEN SOSOM SRSUR SSSSD STSTP SVSLV SXSXM SYSYR SZSWZ TCTCA TDTCD TFATF TGTGO THTHA TJTJK TKTKL TLTLS TMTKM TNTUN TOTON TRTUR TTTTO TVTUV TZTZA UAUKR UGUGA UMUMI USUSA UYURY UZUZB VAVAT VCVCT VEVEN VGVGB VIVIR VNVNM VUVUT WFWLF WSWSM YEYEM YTMYT ZAZAF ZMZMB ZWZWE TWTWN".split(" ").map(pair=>[pair.slice(0,2), pair.slice(2)]);
function flag(cc) {
  return Array.from(cc, c=>String.fromCodePoint(c.charCodeAt(0)+127397)).join("");
}
const byCode = new Map();
const prefixes = new Map();
for (const [cc, iso] of regions) {
  byCode.set(cc, iso);
  byCode.set(iso, iso);
  byCode.set(flag(cc), iso);
  prefixes.set(iso, iso + flag(cc));
}
byCode.set("UK", "GBR");

for (const [, pattern, emoji] of config.matchAll(/^emoji=([^,\r\n]+),(.+)$/gm)) {
  for (const iso of pattern.replace(/^\((.+)\)$/, "$1").split("|")) {
    if (!prefixes.has(iso)) throw Error("Unknown region: " + iso);
    prefixes.set(iso, iso + emoji.trim());
  }
}

export function identify(label) {
  label = label.replace(/(\d)\s*[KMGTPEZYRQ]i?B(?![a-z0-9])/gi, "$1 ").trimStart();
  const leading = label.match(/^([A-Za-z]{2,3})(?![A-Za-z])/)?.[1];
  const code = byCode.get(leading?.toUpperCase());
  if (code) return code;
  for (const [emoji] of label.matchAll(/[\u{1f1e6}-\u{1f1ff}]{2}/gu)) {
    if (byCode.has(emoji)) return byCode.get(emoji);
  }
  for (const [, token] of label.matchAll(/(?:^|[^A-Za-z])([A-Z]{2,3})(?![A-Za-z])/g)) {
    if (byCode.has(token)) return byCode.get(token);
  }
}

export function prefix(iso) {
  return prefixes.get(iso);
}
