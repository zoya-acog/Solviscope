"use client";
import React, { useEffect, useRef, useState, useId } from 'react';

declare global {
  interface Window {
    jsmeOnLoad: () => void;
    JSApplet: any;
  }
}

interface JsmeEditorProps {
  smiles: string;
  onChange: (smiles: string) => void;
  width?: string;
  height?: string;
}

export default function JsmeEditor({ smiles, onChange, width = "100%", height = "300px" }: JsmeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const appletRef = useRef<any>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const rawId = useId();
  // Strip colons from useId because JSME might use document.getElementById which can choke on colons in some older logic, though usually fine.
  const id = useRef(`jsme-${rawId.replace(/:/g, '')}`);

  useEffect(() => {
    if (window.JSApplet && window.JSApplet.JSME) {
      setIsLoaded(true);
      return;
    }

    if (!document.getElementById('jsme-script')) {
      const script = document.createElement('script');
      script.id = 'jsme-script';
      script.src = "https://jsme-editor.github.io/dist/jsme/jsme.nocache.js";
      document.head.appendChild(script);
      
      const originalOnLoad = window.jsmeOnLoad;
      window.jsmeOnLoad = () => {
        setIsLoaded(true);
        if (originalOnLoad) originalOnLoad();
      };
    } else {
      const checkInterval = setInterval(() => {
        if (window.JSApplet && window.JSApplet.JSME) {
          setIsLoaded(true);
          clearInterval(checkInterval);
        }
      }, 100);
      return () => clearInterval(checkInterval);
    }
  }, []);

  useEffect(() => {
    if (isLoaded && containerRef.current && !appletRef.current) {
      appletRef.current = new window.JSApplet.JSME(id.current, width, height, {
        options: "oldlook,star,autoez"
      });
      appletRef.current.setCallBack("AfterStructureModified", (event: any) => {
        if (event.src && event.src.smiles) {
          onChange(event.src.smiles());
        }
      });
      if (smiles) {
        appletRef.current.readGenericMolecularInput(smiles);
      }
    }

    return () => {
      if (appletRef.current) {
        if (containerRef.current) {
          containerRef.current.innerHTML = '';
        }
        appletRef.current = null;
      }
    };
  }, [isLoaded, width, height]);

  // Handle external smiles updates
  useEffect(() => {
    if (appletRef.current && smiles) {
      const currentSmiles = appletRef.current.smiles();
      if (currentSmiles !== smiles) {
        appletRef.current.readGenericMolecularInput(smiles);
      }
    }
  }, [smiles]);

  return <div id={id.current} ref={containerRef} style={{ width, height }} />;
}
