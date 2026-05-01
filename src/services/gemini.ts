import { GoogleGenAI, Type as GeminiType } from "@google/genai";
import { Slide, SlideType, VisualTheme } from "../types";

const getAI = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing");
  return new GoogleGenAI({ apiKey });
};

const CONTENT_MODEL = "gemini-3-flash-preview";
const IMAGE_MODEL = "gemini-2.5-flash-image";

export async function generateLessonContent(topic: string, objectives?: string): Promise<Slide[]> {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: CONTENT_MODEL,
    contents: `As an experienced Teacher and Global Educator, design a comprehensive 11-slide deck for "${topic}" tailored for Primary 5 / Year 5 pupils (approx. 9 years old).
    ${objectives ? `\nCORE OBJECTIVES/WALT PROVIDED BY USER: "${objectives}"\n` : ""}
    
    ### TEACHING PRINCIPLES:
    1. **Notebook-Friendly Headings**: Titles must be what children should write in their notebooks (e.g., "What is a Square?" instead of "Geometric Introduction").
    2. **Teacher Persona**: Use clear, encouraging, and detailed explanations as if speaking directly to the class. 
    3. **NO MARKDOWN SYMBOLS**: Do NOT use "**" for bolding or any other markdown symbols in the 'content' field. Use plain text.
    4. **Detail**: Provide clear bullet points (-) but ensure the concept is fully explained. Aim for 30-50 words per slide for clarity.
    
    ### SLIDE SEQUENCE (11 SLIDES):
    - **Slide 1: Hook** [5 Mins]: A challenge or story to start.
    - **Slide 2: WALT** [2 Mins]: We Are Learning To...
    - **Slide 3: Vocabulary** [5 Mins]: Key words for the lesson.
    - **Slide 4: The Main Rule** [5 Mins]: The "Must-Know" fact.
    - **Slide 5: Step-by-Step** [4 Mins]: How to do it.
    - **Slide 6: Practice Time** [5 Mins]: Simple questions.
    - **Slide 7: Compare & Contrast** [5 Mins]: Seeing the difference.
    - **Slide 8: Big Challenge** [7 Mins]: Harder problem.
    - **Slide 9: Spot the Mistake** [5 Mins]: Be the teacher/detective.
    - **Slide 10: Summary** [3 Mins]: Re-cap of today.
    - **Slide 11: Try at Home** [2 Mins]: Real world connection.
    
    ### MANDATORY COMPONENTS:
    - **title**: Notebook-ready heading.
    - **type**: Slide category.
    - **timeEstimate**: e.g., "5 Mins".
    - **content**: Detailed but clear teacher explanation. NO "**" symbols. Focus on bullet points (-).
    - **isHandsOn**: Boolean.
    - **methodology**: (KEEP HIDDEN/INTERNAL)
    - **textbookRef**: (KEEP HIDDEN/INTERNAL)
    - **speakerNotes**: Exhaustive teacher script.
    - **illustrationPrompt**: Description for a visual rendering.
    
    Return as a JSON array of 11 objects.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: GeminiType.ARRAY,
        items: {
          type: GeminiType.OBJECT,
          properties: {
            title: { type: GeminiType.STRING },
            type: { type: GeminiType.STRING, enum: ["HOOK", "EXPLANATION", "EXERCISE", "SUMMARY"] },
            timeEstimate: { type: GeminiType.STRING },
            waltObjectives: { type: GeminiType.STRING },
            vocabularyCorner: { type: GeminiType.ARRAY, items: { type: GeminiType.STRING } },
            keyLearningPoints: { type: GeminiType.ARRAY, items: { type: GeminiType.STRING } },
            content: { type: GeminiType.STRING },
            isHandsOn: { type: GeminiType.BOOLEAN },
            methodology: { type: GeminiType.STRING },
            textbookRef: { type: GeminiType.STRING },
            speakerNotes: { type: GeminiType.STRING },
            illustrationPrompt: { type: GeminiType.STRING }
          },
          required: ["title", "type", "timeEstimate", "waltObjectives", "vocabularyCorner", "keyLearningPoints", "content", "isHandsOn", "methodology", "textbookRef", "speakerNotes", "illustrationPrompt"]
        }
      }
    }
  });

  const slidesData = JSON.parse(response.text || "[]");
  return slidesData.map((s: any, index: number) => ({
    ...s,
    id: index + 1
  }));
}

export async function convertPPTXToSlides(slideTexts: string[]): Promise<Slide[]> {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: CONTENT_MODEL,
    contents: `Transform these extracted slide texts into structured lesson slides as an experienced Teacher. 
    Slide Texts: ${JSON.stringify(slideTexts)}
    
    ### CRITICAL INSTRUCTIONS:
    1. **NOTEBOOK TITLES**: Headlines should be what kids copy (e.g., "Main Topic").
    2. **DETAIL**: Explain concepts clearly in a teacher persona.
    3. **NO MARKDOWN**: Remove all "**" markers.
    4. **TIMING**: Assign a teacher-managed time estimate to every slide.
    
    For each slide, extract:
    - title 
    - type (HOOK, EXPLANATION, EXERCISE, or SUMMARY)
    - content (Detailed teacher explanation, plain text only)
    - timeEstimate
    
    Return as a JSON array of slide objects.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: GeminiType.ARRAY,
        items: {
          type: GeminiType.OBJECT,
          properties: {
            title: { type: GeminiType.STRING },
            type: { type: GeminiType.STRING, enum: ["HOOK", "EXPLANATION", "EXERCISE", "SUMMARY"] },
            timeEstimate: { type: GeminiType.STRING },
            waltObjectives: { type: GeminiType.STRING },
            vocabularyCorner: { type: GeminiType.ARRAY, items: { type: GeminiType.STRING } },
            keyLearningPoints: { type: GeminiType.ARRAY, items: { type: GeminiType.STRING } },
            content: { type: GeminiType.STRING },
            isHandsOn: { type: GeminiType.BOOLEAN },
            methodology: { type: GeminiType.STRING },
            textbookRef: { type: GeminiType.STRING },
            speakerNotes: { type: GeminiType.STRING },
            illustrationPrompt: { type: GeminiType.STRING }
          },
          required: ["title", "type", "timeEstimate", "waltObjectives", "vocabularyCorner", "keyLearningPoints", "content", "isHandsOn", "methodology", "textbookRef", "speakerNotes", "illustrationPrompt"]
        }
      }
    }
  });

  const slidesData = JSON.parse(response.text || "[]");
  return slidesData.map((s: any, index: number) => ({
    ...s,
    id: index + 1
  }));
}

export async function editSlidesWithChat(currentSlides: Slide[], userMessage: string): Promise<Slide[]> {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: CONTENT_MODEL,
    contents: `Modify the following lesson slides as an experienced Teacher, maintaining notebook-friendly titles and clear teacher explanations with NO markdown symbols.
    Current Slides: ${JSON.stringify(currentSlides)}
    User Request: "${userMessage}"
    
    Apply the requested changes across all relevant slides. 
    You MUST return the ENTIRE updated slides array.
    Return as a JSON array of slide objects.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: GeminiType.ARRAY,
        items: {
          type: GeminiType.OBJECT,
          properties: {
            title: { type: GeminiType.STRING },
            type: { type: GeminiType.STRING, enum: ["HOOK", "EXPLANATION", "EXERCISE", "SUMMARY"] },
            timeEstimate: { type: GeminiType.STRING },
            waltObjectives: { type: GeminiType.STRING },
            vocabularyCorner: { type: GeminiType.ARRAY, items: { type: GeminiType.STRING } },
            keyLearningPoints: { type: GeminiType.ARRAY, items: { type: GeminiType.STRING } },
            content: { type: GeminiType.STRING },
            isHandsOn: { type: GeminiType.BOOLEAN },
            methodology: { type: GeminiType.STRING },
            textbookRef: { type: GeminiType.STRING },
            speakerNotes: { type: GeminiType.STRING },
            illustrationPrompt: { type: GeminiType.STRING }
          },
          required: ["title", "type", "timeEstimate", "waltObjectives", "vocabularyCorner", "keyLearningPoints", "content", "isHandsOn", "methodology", "textbookRef", "speakerNotes", "illustrationPrompt"]
        }
      }
    }
  });

  const slidesData = JSON.parse(response.text || "[]");
  return slidesData.map((s: any, index: number) => ({
    ...s,
    id: index + 1
  }));
}

export async function extractThemeFromImage(base64Image: string, mimeType: string): Promise<VisualTheme> {
  try {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: CONTENT_MODEL,
      contents: {
        parts: [
          { inlineData: { data: base64Image, mimeType } },
          { text: "Extract the visual theme from this slide image. Identify the primary, secondary, and accent HEX colors that match the brand, the font family (serif or sans), and the layout style (modern, classic, or minimal). Return as JSON." }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: GeminiType.OBJECT,
          properties: {
            primaryColor: { type: GeminiType.STRING },
            secondaryColor: { type: GeminiType.STRING },
            accentColor: { type: GeminiType.STRING },
            fontFamily: { type: GeminiType.STRING, enum: ["serif", "sans"] },
            layoutStyle: { type: GeminiType.STRING, enum: ["modern", "classic", "minimal"] }
          },
          required: ["primaryColor", "secondaryColor", "accentColor", "fontFamily", "layoutStyle"]
        }
      }
    });

    const result = JSON.parse(response.text || "{}");
    return {
      primaryColor: result.primaryColor || "#4F46E5",
      secondaryColor: result.secondaryColor || "#F8FAFC",
      accentColor: result.accentColor || "#818CF8",
      fontFamily: result.fontFamily || "sans",
      layoutStyle: result.layoutStyle || "modern"
    };
  } catch (error) {
    console.error("extractThemeFromImage failed:", error);
    return {
      primaryColor: "#4F46E5",
      secondaryColor: "#F8FAFC",
      accentColor: "#818CF8",
      fontFamily: "sans",
      layoutStyle: "modern"
    };
  }
}

export async function extractThemeFromXML(themeXml: string, slideXml: string): Promise<VisualTheme> {
  try {
    const ai = getAI();
    // Trim XML significantly to avoid payload errors
    const trimmedTheme = themeXml.substring(0, 3000);
    const trimmedSlide = slideXml.substring(0, 3000);

    const response = await ai.models.generateContent({
      model: CONTENT_MODEL,
      contents: `Extract the visual theme from these PPTX XML snippets. 
      Theme XML: ${trimmedTheme}
      Slide XML: ${trimmedSlide}
      
      Identify the primary, secondary, and accent HEX colors used for text and backgrounds, the font family (serif or sans), and the layout style (modern, classic, or minimal). Return as JSON.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: GeminiType.OBJECT,
          properties: {
            primaryColor: { type: GeminiType.STRING },
            secondaryColor: { type: GeminiType.STRING },
            accentColor: { type: GeminiType.STRING },
            fontFamily: { type: GeminiType.STRING, enum: ["serif", "sans"] },
            layoutStyle: { type: GeminiType.STRING, enum: ["modern", "classic", "minimal"] }
          },
          required: ["primaryColor", "secondaryColor", "accentColor", "fontFamily", "layoutStyle"]
        }
      }
    });

    const result = JSON.parse(response.text || "{}");
    return {
      primaryColor: result.primaryColor || "#4F46E5",
      secondaryColor: result.secondaryColor || "#F8FAFC",
      accentColor: result.accentColor || "#818CF8",
      fontFamily: result.fontFamily || "sans",
      layoutStyle: result.layoutStyle || "modern"
    };
  } catch (error) {
    console.error("extractThemeFromXML failed:", error);
    return {
      primaryColor: "#4F46E5",
      secondaryColor: "#F8FAFC",
      accentColor: "#818CF8",
      fontFamily: "sans",
      layoutStyle: "modern"
    };
  }
}

export async function generateIllustration(prompt: string): Promise<string | null> {
  try {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: {
        parts: [{ text: `A professional pedagogical visual aid for a school lesson: ${prompt}. Focus on being a clear pictorial or diagrammatic representation that supports visual learners. 2D flat-style, clean background, academic but engaging.` }]
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9"
        }
      }
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    return null;
  } catch (error: any) {
    if (error.status === 429) {
      console.warn("Quota exceeded for image generation");
      return null;
    }
    throw error;
  }
}
