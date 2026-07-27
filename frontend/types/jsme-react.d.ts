declare module 'jsme-react' {
  import * as React from 'react';
  export interface JsmeProps {
    height?: string | number;
    width?: string | number;
    options?: string;
    smiles?: string;
    src?: string;
    onChange?: (smiles: string) => void;
  }
  export const Jsme: React.FC<JsmeProps>;
}
