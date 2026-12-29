const translationDefaults = { engine:'web', source:'auto', target:'auto', theme:'system' };
const selectionDefaults = { ...translationDefaults, ...speechDefaults, selection:true, bubble:true,
  instant:false, doubleLookup:false, hoverLookup:false, markVocabulary:false, menu:true, hotkey:true, logSelection:true, exclusions:'', localSites:'' };