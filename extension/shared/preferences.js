const translationDefaults = { engine:'ct2', source:'auto', target:'auto', theme:'system', ct2Model:'opus-mt', ct2ModelDir:'' };
const selectionDefaults = { ...translationDefaults, ...speechDefaults, selection:true, bubble:true,
  wordAssist:false, instant:false, doubleLookup:false, hoverLookup:false, markVocabulary:false, menu:true, hotkey:true, logSelection:true, exclusions:'', localSites:'' };