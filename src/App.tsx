import React, { useState, useRef } from 'react';
import { 
  BookOpen, 
  Upload, 
  Download, 
  Layout, 
  Type as TypeIcon, 
  Tag, 
  AlertCircle, 
  CheckCircle2, 
  Loader2,
  ChevronRight,
  MessageSquare,
  Send,
  Sparkles,
  Presentation,
  Image as ImageIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import JSZip from 'jszip';
import pptxgen from 'pptxgenjs';
import { Slide, VisualTheme, GenerationStatus, SlideType, ChatMessage } from './types';
import { 
  generateLessonContent, 
  extractThemeFromImage, 
  extractThemeFromXML, 
  generateIllustration,
  convertPPTXToSlides,
  editSlidesWithChat
} from './services/gemini';

const DEFAULT_THEME: VisualTheme = {
  primaryColor: '#4F46E5',
  secondaryColor: '#F8FAFC',
  accentColor: '#818CF8',
  fontFamily: 'sans',
  layoutStyle: 'modern'
};

export default function App() {
  const [topic, setTopic] = useState('');
  const [walt, setWalt] = useState('');
  const [slides, setSlides] = useState<Slide[]>([]);
  const [theme, setTheme] = useState<VisualTheme>(DEFAULT_THEME);
  const [status, setStatus] = useState<GenerationStatus | null>(null);
  const [quotaWarning, setQuotaWarning] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-3xl shadow-xl border border-red-100 text-center space-y-4">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Configuration Required</h1>
          <p className="text-slate-500 text-sm">
            The Gemini API key is missing. Please ensure <code className="bg-slate-100 px-1 rounded">GEMINI_API_KEY</code> is set in your environment variables.
          </p>
        </div>
      </div>
    );
  }

  const compressImage = (base64Str: string, maxWidth = 800, maxHeight = 600): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height *= maxWidth / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width *= maxHeight / height;
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7).split(',')[1]);
      };
    });
  };

  const extractColorsFromTheme = (xml: string) => {
    const colors: Record<string, string> = {
      primary: '#141414',
      secondary: '#FFFFFF',
      accent: '#4F46E5'
    };

    // Extract Accent1 (common brand color) - looking for <a:accent1> ... <a:srgbClr val="XXXXXX"/>
    const accentMatch = xml.match(/<a:accent1>.*?<a:srgbClr val="([A-F0-9]{6})"/s);
    if (accentMatch) colors.accent = `#${accentMatch[1]}`;

    // Extract Light 1 (usually background)
    const bgMatch = xml.match(/<a:lt1>.*?<a:srgbClr val="([A-F0-9]{6})"/s);
    if (bgMatch) colors.secondary = `#${bgMatch[1]}`;

    // Extract Dark 1 (usually text)
    const textMatch = xml.match(/<a:dk1>.*?<a:srgbClr val="([A-F0-9]{6})"/s);
    if (textMatch) colors.primary = `#${textMatch[1]}`;

    return colors;
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      if (file.name.endsWith('.pptx')) {
        setStatus({ step: 'Loading PPTX...', progress: 10, isComplete: false });
        setTopic(file.name.replace('.pptx', '').replace(/_/g, ' '));
        const zip = await JSZip.loadAsync(file);
        
        // Manual Theme Extraction
        try {
          const themeXml = await zip.file('ppt/theme/theme1.xml')?.async('string');
          if (themeXml) {
            const colors = extractColorsFromTheme(themeXml);
            setTheme({
              primaryColor: colors.primary,
              secondaryColor: colors.secondary,
              accentColor: colors.accent,
              fontFamily: 'sans',
              layoutStyle: 'classic'
            });
          }
        } catch (themeErr) {
          console.warn("Theme parsing skipped", themeErr);
        }

        // Extract Content
        setStatus({ step: 'Extracting slides...', progress: 40, isComplete: false });
        const slideFiles = Object.keys(zip.files)
          .filter(name => name.startsWith('ppt/slides/slide') && name.endsWith('.xml'))
          .sort((a, b) => {
            const numA = parseInt(a.match(/slide(\d+)\.xml/)?.[1] || '0');
            const numB = parseInt(b.match(/slide(\d+)\.xml/)?.[1] || '0');
            return numA - numB;
          });

        const slideDataStrings: string[] = [];
        for (const filename of slideFiles) {
          const content = await zip.file(filename)?.async('string');
          if (content) {
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(content, "text/xml");
            const textNodes = xmlDoc.getElementsByTagName("a:t");
            let slideText = "";
            for (let i = 0; i < textNodes.length; i++) {
              slideText += textNodes[i].textContent + " \n";
            }
            slideDataStrings.push(slideText.trim());
          }
        }

        if (slideDataStrings.length > 0) {
          setStatus({ step: 'Processing with AI...', progress: 80, isComplete: false });
          const importedSlides = await convertPPTXToSlides(slideDataStrings);
          setSlides(importedSlides);
        }
      } else if (file.type.startsWith('image/')) {
        // Just set a topic based on image name
        setTopic(file.name.split('.')[0]);
        setStatus({ step: 'Image ready for AI editing!', progress: 100, isComplete: true });
        setTimeout(() => setStatus(null), 2000);
        return;
      }
      setStatus({ step: 'Success!', progress: 100, isComplete: true });
      setTimeout(() => setStatus(null), 2000);
    } catch (error) {
      console.error('File processing failed:', error);
      setStatus({ step: 'Processing failed', progress: 0, isComplete: true, error: 'Could not process file' });
    }
  };

  const generateLesson = async () => {
    if (!topic) return;
    
    setQuotaWarning(false);
    setStatus({ step: 'Generating lesson content...', progress: 20, isComplete: false });
    
    try {
      const generatedSlides = await generateLessonContent(topic, walt);
      setSlides(generatedSlides);
      
      setStatus({ step: 'Lesson ready!', progress: 100, isComplete: true });
      setTimeout(() => setStatus(null), 3000);
    } catch (error) {
      console.error('Generation failed:', error);
      setStatus({ step: 'Generation failed', progress: 0, isComplete: true, error: 'AI processing error' });
    }
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isChatLoading || slides.length === 0) return;

    const userMessage = chatInput.trim();
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setChatInput('');
    setIsChatLoading(true);

    try {
      const updatedSlides = await editSlidesWithChat(slides, userMessage);
      
      // Update illustrations if prompts changed significantly (simplified: always try for now or only if no URL)
      const finalSlides = [...updatedSlides];
      for (let i = 0; i < finalSlides.length; i++) {
        if (!finalSlides[i].illustrationUrl) {
           const illust = await generateIllustration(finalSlides[i].illustrationPrompt || '');
           if (illust) finalSlides[i].illustrationUrl = illust;
        }
      }

      setSlides(finalSlides);
      setMessages(prev => [...prev, { role: 'assistant', content: "I've updated the slides based on your requests." }]);
    } catch (error) {
      console.error('Chat update failed:', error);
      setMessages(prev => [...prev, { role: 'assistant', content: "Sorry, I couldn't process those changes. Please try again." }]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const exportToPPTX = () => {
    try {
      // In version 4.x, pptxgenjs is often the constructor itself
      let pres;
      try {
        pres = new (pptxgen as any)();
      } catch (e) {
        // Fallback for different module resolutions
        const PptxGen = (pptxgen as any).default || pptxgen;
        pres = new PptxGen();
      }
      pres.layout = 'LAYOUT_16x9';

    slides.forEach((slide) => {
      const s = pres.addSlide();
      s.background = { color: theme.secondaryColor };

      // Title
      const titleFont = theme.fontFamily === 'serif' ? 'Times New Roman' : 'Arial';
      const bodyFont = theme.fontFamily === 'serif' ? 'Times New Roman' : 'Arial';

      s.addText(slide.title.toUpperCase(), {
        x: 0.5, y: 0.3, w: '90%', h: 0.7,
        fontSize: 28,
        color: theme.primaryColor,
        bold: true,
        fontFace: titleFont
      });

      // Time Estimate
      s.addText(`TIME: ${slide.timeEstimate}`, {
        x: 0.5, y: 0.9, w: '20%', h: 0.3,
        fontSize: 10,
        color: theme.accentColor,
        bold: true,
        fontFace: titleFont
      });

      // Content
      s.addText(slide.content, {
        x: 0.5, y: 1.6, w: slide.illustrationUrl ? '50%' : '90%', h: 3,
        fontSize: 16,
        color: '#334155',
        fontFace: bodyFont,
        valign: 'top'
      });

      // Illustration
      if (slide.illustrationUrl) {
        s.addImage({
          data: slide.illustrationUrl,
          x: 5.5, y: 1.6, w: 3.8, h: 2.8
        });
      }

      // Speaker Notes
      s.addNotes(slide.speakerNotes);
    });

    pres.writeFile({ fileName: `Lesson_${topic.replace(/\s+/g, '_')}.pptx` });
    } catch (err) {
      console.error("PPTX Export failed:", err);
    }
  };

  const generateSlideImage = async (index: number) => {
    if (!slides[index] || slides[index].illustrationUrl || !slides[index].illustrationPrompt) return;
    
    // Don't retry immediately if recently failed or quota hit
    if (quotaWarning) {
      setTimeout(() => setQuotaWarning(false), 30000); // Reset warning after 30s
      return;
    }

    try {
      const illustration = await generateIllustration(slides[index].illustrationPrompt || '');
      if (illustration) {
        const updatedSlides = [...slides];
        updatedSlides[index].illustrationUrl = illustration;
        setSlides(updatedSlides);
      } else {
        setQuotaWarning(true);
      }
    } catch (error) {
      console.error('Image generation failed:', error);
      setQuotaWarning(true);
    }
  };

  React.useEffect(() => {
    if (slides.length > 0 && !slides[activeSlide]?.illustrationUrl) {
      generateSlideImage(activeSlide);
    }
  }, [activeSlide, slides.length]);

  return (
    <div className="min-h-screen bg-[#E4E3E0] text-[#141414] font-sans flex overflow-hidden">
      {slides.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-slate-50 relative overflow-hidden">
          {/* Animated Background Elements */}
          <div className="absolute top-0 left-0 w-full h-full opacity-5 pointer-events-none">
            <div className="absolute top-10 left-10 w-64 h-64 bg-indigo-600 rounded-full blur-3xl animate-pulse" />
            <div className="absolute bottom-10 right-10 w-96 h-96 bg-emerald-600 rounded-full blur-3xl animate-pulse delay-700" />
          </div>

          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl w-full text-center space-y-12 relative z-10"
          >
            <div className="space-y-4">
              <div className="w-20 h-20 bg-indigo-600 rounded-3xl flex items-center justify-center mx-auto shadow-2xl transform revolve-12">
                <Presentation className="text-white w-10 h-10" />
              </div>
              <h1 className="text-5xl font-black tracking-tight font-serif italic text-slate-900">
                LessonTransformer <span className="text-indigo-600 opacity-80">AI</span>
              </h1>
              <p className="text-xl text-slate-500 max-w-lg mx-auto leading-relaxed">
                Import your PowerPoint slides and use AI to edit, enhance, or gamify them in real-time.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="group p-8 bg-white border border-slate-200 rounded-[2.5rem] hover:border-indigo-500 hover:shadow-2xl transition-all text-left space-y-4 relative overflow-hidden"
              >
                <div className="w-12 h-12 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-lg">Upload PowerPoint</h3>
                  <p className="text-sm text-slate-400">Import your PPTX exactly as it is</p>
                </div>
                <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-20 transition-opacity">
                  <Presentation className="w-24 h-24" />
                </div>
              </button>

              <div className="p-8 bg-white border border-slate-200 rounded-[2.5rem] space-y-4 text-left">
                <div className="w-12 h-12 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-600">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono uppercase opacity-50 block">Lesson Topic</label>
                    <input 
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="e.g. Photosynthesis, Algebra..."
                      className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono uppercase opacity-50 block">WALT / Objectives (Optional)</label>
                    <textarea 
                      value={walt}
                      onChange={(e) => setWalt(e.target.value)}
                      placeholder="e.g. Identify parts of a plant, describe the process of..."
                      className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none h-20 resize-none"
                    />
                  </div>
                  <button 
                    onClick={generateLesson}
                    disabled={!topic || (status && !status.isComplete)}
                    className="w-full py-3 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg hover:shadow-indigo-500/20 transition-all"
                  >
                    <Sparkles className="w-4 h-4" />
                    Generate AI Lesson
                  </button>
                </div>
              </div>
            </div>

            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileUpload} 
              className="hidden" 
              accept=".pptx"
            />

            {status && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="fixed bottom-12 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-white px-8 py-4 rounded-full shadow-2xl border border-slate-100 min-w-[320px]"
              >
                <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
                <div className="flex-1 space-y-1">
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{status.step}</p>
                  <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-600 transition-all duration-300" style={{ width: `${status.progress}%` }} />
                  </div>
                </div>
              </motion.div>
            )}
          </motion.div>
        </div>
      ) : (
        <>
          {/* Sidebar Navigation */}
          <aside className="w-24 bg-white border-r border-[#141414] flex flex-col items-center py-8 gap-4 overflow-y-auto shrink-0">
            <div 
              className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center mb-4 cursor-pointer"
              onClick={() => setSlides([])}
            >
              <Presentation className="text-white w-6 h-6" />
            </div>
            {slides.map((_, i) => (
              <button 
                key={i}
                onClick={() => setActiveSlide(i)}
                className={`w-12 h-12 rounded-2xl font-mono text-sm transition-all flex items-center justify-center flex-col gap-1 shrink-0 ${
                  activeSlide === i 
                    ? 'bg-[#141414] text-white shadow-lg' 
                    : 'bg-white border border-slate-100 text-slate-400 hover:border-indigo-400 hover:text-indigo-600'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </aside>

          {/* Main Editor Content */}
          <main className="flex-1 flex overflow-hidden">
            <div className="flex-1 flex flex-col relative overflow-hidden bg-slate-50">
              {/* Toolbar */}
              <header className="h-16 bg-white border-b border-[#141414] flex items-center justify-between px-8 shrink-0">
                <div className="flex items-center gap-4">
                  <h2 className="font-bold text-sm truncate max-w-xs">{topic || 'Untitled Lesson'}</h2>
                  <div className="h-4 w-[1px] bg-slate-200" />
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: theme.primaryColor }} />
                    <span className="text-[10px] uppercase font-mono opacity-40">{theme.layoutStyle} Theme</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  {status && (
                    <div className="flex items-center gap-2 text-[10px] font-bold text-indigo-600 animate-pulse">
                       <Loader2 className="w-3 h-3 animate-spin" />
                       {status.step}
                    </div>
                  )}
                  <button 
                    onClick={exportToPPTX}
                    className="flex items-center gap-2 px-6 py-2 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 transition-all shadow-md active:scale-95"
                  >
                    <Download className="w-4 h-4" />
                    Export
                  </button>
                </div>
              </header>

              {/* Preview Area */}
              <div className="flex-1 p-8 overflow-y-auto">
                <div className="max-w-4xl mx-auto">
                  <AnimatePresence mode="wait">
                    <motion.div 
                      key={activeSlide}
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 1.02 }}
                      className="aspect-video bg-white rounded-[3rem] shadow-2xl border border-[#141414] overflow-hidden flex flex-col relative"
                      style={{ backgroundColor: theme.secondaryColor }}
                    >
                      <div className="p-16 flex-1 flex flex-col">
                        <div className="mb-10 flex justify-between items-start">
                          <h3 
                            className="text-5xl font-black leading-tight uppercase transition-all tracking-tight max-w-2xl"
                            style={{ color: theme.primaryColor }}
                          >
                            {slides[activeSlide].title}
                          </h3>
                          <div className="bg-indigo-600 text-white px-4 py-2 rounded-2xl text-sm font-black tracking-widest shadow-lg transform rotate-2">
                             {slides[activeSlide].timeEstimate}
                          </div>
                        </div>
                        
                        <div className="flex-1 flex gap-12">
                          <div className="flex-1">
                            <p 
                              className="text-2xl leading-relaxed whitespace-pre-line font-medium"
                              style={{ color: theme.primaryColor, opacity: 0.85 }}
                            >
                              {slides[activeSlide].content}
                            </p>
                          </div>

                          <div className="w-[380px] shrink-0">
                            <div className="aspect-[4/3] bg-slate-100 rounded-[2.5rem] overflow-hidden border-2 border-dashed border-slate-200/50 shadow-inner flex items-center justify-center relative">
                              {slides[activeSlide].illustrationUrl ? (
                                <img 
                                  src={slides[activeSlide].illustrationUrl} 
                                  alt="Illustration" 
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="text-center p-8 space-y-4">
                                  {quotaWarning ? (
                                    <>
                                      <AlertCircle className="w-8 h-8 text-amber-500 mx-auto animate-pulse" />
                                      <div className="space-y-1">
                                        <p className="text-[10px] font-bold uppercase tracking-tight text-amber-600">Daily Quota Limited</p>
                                        <p className="text-[9px] text-slate-400 font-medium">Wait 60s or check your account limits.</p>
                                      </div>
                                    </>
                                  ) : (
                                    <>
                                      <Loader2 className="w-8 h-8 text-indigo-200 mx-auto animate-spin" />
                                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300">Generating Visual...</p>
                                    </>
                                  )}
                                  <button 
                                    onClick={() => {
                                      setQuotaWarning(false);
                                      generateSlideImage(activeSlide);
                                    }}
                                    className="px-4 py-1.5 bg-white border border-slate-200 rounded-full text-[9px] font-bold hover:border-indigo-500 transition-all shadow-sm"
                                  >
                                    RETRY GENERATION
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="px-12 py-6 bg-black/5 flex justify-end items-center text-[10px] font-bold uppercase tracking-widest opacity-30 mt-auto">
                        <div>Slide {activeSlide + 1} OF {slides.length}</div>
                      </div>
                    </motion.div>
                  </AnimatePresence>

                  <div className="mt-8 space-y-4">
                    <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
                      <h4 className="text-[10px] font-mono uppercase opacity-40 mb-3 flex items-center gap-2 font-bold">
                        <TypeIcon className="w-3 h-3 text-indigo-500" />
                        Pedagogical Guidance (Notes)
                      </h4>
                      <p className="text-slate-600 text-sm leading-relaxed font-serif italic italic-shadow text-justify">
                        {slides[activeSlide].speakerNotes}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Chat Editor Sidebar */}
            <aside className="w-[400px] bg-white border-l border-[#141414] flex flex-col shadow-2xl relative z-20">
              <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    AI Slide Editor
                  </h3>
                  <p className="text-[10px] text-slate-400 font-medium mt-1">Refine your lesson with prompts</p>
                </div>
                <div className="px-2 py-1 bg-indigo-600 text-white text-[8px] font-bold rounded-lg tracking-tighter">PREMIUM</div>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-6 opacity-30">
                    <div className="p-4 bg-slate-50 rounded-full">
                      <MessageSquare className="w-8 h-8" />
                    </div>
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-widest text-slate-900">Start Editing</p>
                      <p className="text-xs leading-relaxed max-w-[200px]">
                        "Make the slides more interactive", "Change the difficulty for advanced students", or "Fix the definitions".
                      </p>
                    </div>
                  </div>
                ) : (
                  messages.map((msg, i) => (
                    <motion.div 
                      initial={{ opacity: 0, x: msg.role === 'user' ? 10 : -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      key={i} 
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div 
                        className={`max-w-[90%] p-4 rounded-2xl text-sm leading-relaxed shadow-sm ${
                          msg.role === 'user' 
                            ? 'bg-indigo-600 text-white rounded-tr-none' 
                            : 'bg-slate-100 text-slate-700 rounded-tl-none border border-slate-200'
                        }`}
                      >
                        {msg.content}
                      </div>
                    </motion.div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="p-6 border-t border-slate-100 bg-slate-50/30">
                <form onSubmit={handleChat} className="space-y-4">
                  <div className="relative group">
                    <textarea
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask AI to modify your slides..."
                      className="w-full p-4 pr-14 bg-white border border-slate-200 rounded-3xl focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none transition-all resize-none text-sm h-32 shadow-sm"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleChat(e as any);
                        }
                      }}
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || isChatLoading}
                      className="absolute right-3 bottom-3 p-3 bg-indigo-600 text-white rounded-2xl hover:bg-indigo-700 transition-all shadow-lg active:scale-95 disabled:opacity-50 disabled:scale-100"
                    >
                      {isChatLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                    </button>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {['Make it easier', 'Add more facts', 'Gamify tasks'].map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => setChatInput(suggestion)}
                        className="px-3 py-1 bg-white border border-slate-200 rounded-full text-[10px] font-medium text-slate-500 hover:border-indigo-400 hover:text-indigo-600 transition-all shadow-sm"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </form>
              </div>
            </aside>
          </main>
        </>
      )}
    </div>
  );
}
