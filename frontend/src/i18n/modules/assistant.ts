import type { Language } from '../translations';

export interface AssistantTranslations {
  title: string;
  subtitle: string;
  conversations: string;
  conversationHistory: string;
  newConversation: string;
  loadingHistory: string;
  noConversations: string;
  deleteConversation: string;
  welcomeTitle: string;
  welcomeDesc: string;
  suggestedQuestions: string;
  suggestion1: string;
  suggestion2: string;
  suggestion3: string;
  suggestion4: string;
  suggestion5: string;
  suggestion6: string;
  inputPlaceholder: string;
  send: string;
  recordVoice: string;
  stopRecording: string;
  recording: string;
  cancel: string;
  stop: string;
  discard: string;
  sendVoice: string;
  uploading: string;
  voiceDraftAwaitingRetry: string;
  retry: string;
  clarificationNeeded: string;
  confirmVoiceCommand: string;
  originalTranscript: string;
  confirmAndContinue: string;
  voiceResponseReady: string;
  showTranscript: string;
  hideTranscript: string;
  partialResponse: string;
  generatingVoice: string;
  loadingAudio: string;
  playAudio: string;
  pauseAudio: string;
  resumeAudio: string;
  stopAudio: string;
  retryAudio: string;
  playbackFailed: string;
  autoplayBlocked: string;
  unableToPlayAudio: string;
  clickPlayToResume: string;
}

export const assistantTranslations: Record<Language, AssistantTranslations> = {
  en: {
    title: 'Smart Dairy AI Assistant',
    subtitle: 'Ask about milk collection, farmers, feed stock, expenses & analytics',
    conversations: 'Conversations',
    conversationHistory: 'Conversation history',
    newConversation: 'New Conversation',
    loadingHistory: 'Loading history...',
    noConversations: 'No conversations yet. Start by asking a question.',
    deleteConversation: 'Delete conversation',
    welcomeTitle: 'How can I help with your dairy today?',
    welcomeDesc: 'Query live milk collection, farmer ledgers, feed stock, expenses, and daily trends.',
    suggestedQuestions: 'Suggested Questions',
    suggestion1: 'How much milk was collected today?',
    suggestion2: "Show yesterday's milk collection summary.",
    suggestion3: 'Find farmer 105 and show their advance balance.',
    suggestion4: 'Show available feed stock.',
    suggestion5: 'Show monthly expenses for this month.',
    suggestion6: 'Show daily milk collection trends for the last 7 days.',
    inputPlaceholder: 'Ask about milk collection, farmer 105, feed stock, expenses...',
    send: 'Send',
    recordVoice: 'Record voice message',
    stopRecording: 'Stop recording',
    recording: 'Recording...',
    cancel: 'Cancel',
    stop: 'Stop',
    discard: 'Discard',
    sendVoice: 'Send Voice',
    uploading: 'Uploading',
    voiceDraftAwaitingRetry: 'Voice message awaiting retry (preserved locally).',
    retry: 'Retry',
    clarificationNeeded: 'Clarification Needed Before Proceeding',
    confirmVoiceCommand: 'Confirm Voice Command',
    originalTranscript: 'Original transcript:',
    confirmAndContinue: 'Confirm & Continue',
    voiceResponseReady: 'Voice response ready.',
    showTranscript: 'Show transcript',
    hideTranscript: 'Hide transcript',
    partialResponse: 'Partial response — unavailable right now:',
    generatingVoice: 'Generating voice...',
    loadingAudio: 'Loading audio...',
    playAudio: 'Play',
    pauseAudio: 'Pause',
    resumeAudio: 'Resume',
    stopAudio: 'Stop',
    retryAudio: 'Retry',
    playbackFailed: 'Audio playback failed. Click Retry to regenerate.',
    autoplayBlocked: 'Autoplay blocked by browser. Click Play to listen.',
    unableToPlayAudio: 'Unable to generate or play audio.',
    clickPlayToResume: 'Click Play to resume audio.',
  },
  hi: {
    title: 'स्मार्ट डेयरी AI असिस्टेंट',
    subtitle: 'दूध संग्रह, किसान, पशु आहार स्टॉक, खर्च और विश्लेषण के बारे में पूछें',
    conversations: 'बातचीत',
    conversationHistory: 'बातचीत का इतिहास',
    newConversation: 'नई बातचीत',
    loadingHistory: 'इतिहास लोड हो रहा है...',
    noConversations: 'अभी तक कोई बातचीत नहीं। एक प्रश्न पूछकर शुरुआत करें।',
    deleteConversation: 'बातचीत हटाएं',
    welcomeTitle: 'आज मैं आपकी डेयरी में क्या मदद कर सकता हूँ?',
    welcomeDesc: 'लाइव दूध संग्रह, किसान खाता, पशु आहार स्टॉक, खर्च और दैनिक रुझान देखें।',
    suggestedQuestions: 'सुझाए गए प्रश्न',
    suggestion1: 'आज कितना दूध संग्रह हुआ?',
    suggestion2: 'कल के दूध संग्रह का सारांश दिखाएं।',
    suggestion3: 'किसान 105 को खोजें और उनका एडवांस बैलेंस दिखाएं।',
    suggestion4: 'उपलब्ध पशु आहार स्टॉक दिखाएं।',
    suggestion5: 'इस महीने का मासिक खर्च दिखाएं।',
    suggestion6: 'पिछले 7 दिनों के दैनिक दूध संग्रह का रुझान दिखाएं।',
    inputPlaceholder: 'दूध संग्रह, किसान 105, पशु आहार स्टॉक, खर्च के बारे में पूछें...',
    send: 'भेजें',
    recordVoice: 'वॉइस संदेश रिकॉर्ड करें',
    stopRecording: 'रिकॉर्डिंग रोकें',
    recording: 'रिकॉर्डिंग...',
    cancel: 'रद्द करें',
    stop: 'रोकें',
    discard: 'हटाएं',
    sendVoice: 'वॉइस भेजें',
    uploading: 'अपलोड हो रहा है',
    voiceDraftAwaitingRetry: 'वॉइस संदेश पुनः प्रयास की प्रतीक्षा में है (स्थानीय रूप से सहेजा गया)।',
    retry: 'पुनः प्रयास करें',
    clarificationNeeded: 'आगे बढ़ने से पहले स्पष्टीकरण आवश्यक है',
    confirmVoiceCommand: 'वॉइस कमांड की पुष्टि करें',
    originalTranscript: 'मूल प्रतिलेख:',
    confirmAndContinue: 'पुष्टि करें और आगे बढ़ें',
    voiceResponseReady: 'वॉइस उत्तर तैयार है।',
    showTranscript: 'टेक्स्ट दिखाएं',
    hideTranscript: 'टेक्स्ट छिपाएं',
    partialResponse: 'आंशिक उत्तर — अभी उपलब्ध नहीं है:',
    generatingVoice: 'आवाज़ बन रही है...',
    loadingAudio: 'ऑडियो लोड हो रहा है...',
    playAudio: 'चलाएं',
    pauseAudio: 'रोकें',
    resumeAudio: 'जारी रखें',
    stopAudio: 'बंद करें',
    retryAudio: 'पुनः प्रयास करें',
    playbackFailed: 'ऑडियो चलाने में विफल। पुनः बनाने के लिए Retry पर क्लिक करें।',
    autoplayBlocked: 'ब्राउज़र ने ऑटोप्ले रोका। सुनने के लिए Play पर क्लिक करें।',
    unableToPlayAudio: 'ऑडियो बनाने या चलाने में असमर्थ।',
    clickPlayToResume: 'ऑडियो जारी रखने के लिए Play पर क्लिक करें।',
  },
  mr: {
    title: 'स्मार्ट डेअरी AI असिस्टंट',
    subtitle: 'दूध संकलन, शेतकरी, पशुखाद्य साठा, खर्च आणि विश्लेषणाबद्दल विचारा',
    conversations: 'संभाषणे',
    conversationHistory: 'संभाषण इतिहास',
    newConversation: 'नवीन संभाषण',
    loadingHistory: 'इतिहास लोड होत आहे...',
    noConversations: 'अद्याप कोणतेही संभाषण नाही. प्रश्न विचारून सुरुवात करा.',
    deleteConversation: 'संभाषण हटवा',
    welcomeTitle: 'आज मी तुमच्या डेअरीसाठी कशी मदत करू शकतो?',
    welcomeDesc: 'थेट दूध संकलन, शेतकरी खाते, पशुखाद्य साठा, खर्च आणि दैनिक कल पहा.',
    suggestedQuestions: 'सुचवलेले प्रश्न',
    suggestion1: 'आज किती दूध संकलन झाले?',
    suggestion2: 'कालच्या दूध संकलनाचा सारांश दाखवा.',
    suggestion3: 'शेतकरी 105 शोधा आणि त्यांची अॅडव्हान्स बाकी दाखवा.',
    suggestion4: 'उपलब्ध पशुखाद्य साठा दाखवा.',
    suggestion5: 'या महिन्याचा मासिक खर्च दाखवा.',
    suggestion6: 'मागील ७ दिवसांचा दैनिक दूध संकलन कल दाखवा.',
    inputPlaceholder: 'दूध संकलन, शेतकरी 105, पशुखाद्य साठा, खर्चाबद्दल विचारा...',
    send: 'पाठवा',
    recordVoice: 'व्हॉइस संदेश रेकॉर्ड करा',
    stopRecording: 'रेकॉर्डिंग थांबवा',
    recording: 'रेकॉर्डिंग सुरू आहे...',
    cancel: 'रद्द करा',
    stop: 'थांबवा',
    discard: 'हटवा',
    sendVoice: 'व्हॉइस पाठवा',
    uploading: 'अपलोड होत आहे',
    voiceDraftAwaitingRetry: 'व्हॉइस संदेश पुन्हा पाठवण्याच्या प्रतीक्षेत आहे (स्थानिक पातळीवर जतन).',
    retry: 'पुन्हा प्रयत्न करा',
    clarificationNeeded: 'पुढे जाण्यापूर्वी स्पष्टीकरण आवश्यक आहे',
    confirmVoiceCommand: 'व्हॉइस कमांडची पुष्टी करा',
    originalTranscript: 'मूळ मजकूर:',
    confirmAndContinue: 'पुष्टी करा आणि पुढे जा',
    voiceResponseReady: 'व्हॉइस उत्तर तयार आहे.',
    showTranscript: 'मजकूर दाखवा',
    hideTranscript: 'मजकूर लपवा',
    partialResponse: 'अपूर्ण उत्तर — सध्या उपलब्ध नाही:',
    generatingVoice: 'आवाज तयार होत आहे...',
    loadingAudio: 'ऑडिओ लोड होत आहे...',
    playAudio: 'ऐका',
    pauseAudio: 'थांबवा',
    resumeAudio: 'पुढे सुरू करा',
    stopAudio: 'बंद करा',
    retryAudio: 'पुन्हा प्रयत्न करा',
    playbackFailed: 'ऑडिओ प्ले होऊ शकला नाही. पुन्हा तयार करण्यासाठी Retry दाबा.',
    autoplayBlocked: 'ब्राउझरने ऑटोप्ले थांबवला आहे. ऐकण्यासाठी Play दाबा.',
    unableToPlayAudio: 'ऑडिओ तयार किंवा प्ले करता आला नाही.',
    clickPlayToResume: 'पुढे ऐकण्यासाठी Play दाबा.',
  },
};

