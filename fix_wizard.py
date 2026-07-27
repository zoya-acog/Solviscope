import re

with open('frontend/components/PredictionWizard.tsx', 'r') as f:
    content = f.read()

# 1. Extract the New Solute Setup
# It starts at "/* ── Step 1: Solute Setup ── */" and ends right before "/* ── Step 2: Input Method ── */"
new_solute_setup_match = re.search(r'  /\* ── Step 1: Solute Setup ── \*/\n  if \(step === 1\) \{.*?\n  \}\n\n  /\* ── Step 2: Input Method ── \*/', content, re.DOTALL)
if not new_solute_setup_match:
    print("Could not find new solute setup")
    exit(1)

new_solute_setup = new_solute_setup_match.group(0).replace('  /* ── Step 2: Input Method ── */', '')
# Remove it from its current location
content = content.replace(new_solute_setup, '')

# 2. Insert it before the old Input Method
# The old input method is just "  if (step === 1) {\n\n    return (\n      <div className=\"flex h-full flex-col overflow-auto bg-accent/20\">\n        <StepBar current={1}"
old_input_method_start = '  if (step === 1) {\n\n    return (\n      <div className="flex h-full flex-col overflow-auto bg-accent/20">\n        <StepBar current={1} onStepClick={setStep} />'

# Replace old input method header with step 2
new_input_method_start = '  /* ── Step 2: Input Method ── */\n  if (step === 2) {\n\n    return (\n      <div className="flex h-full flex-col overflow-auto bg-accent/20">\n        <StepBar current={2} onStepClick={setStep} />'

content = content.replace(old_input_method_start, new_solute_setup + '\n' + new_input_method_start)

# 3. Fix Validate step
# Currently it is "  /* ── Step 2: Input Method ── */\n  if (step === 2) {\n    const totalResults = validatedRows.length;"
validate_step_old = '  /* ── Step 2: Input Method ── */\n  if (step === 2) {\n    const totalResults = validatedRows.length;'
validate_step_new = '  /* ── Step 3: Validate ── */\n  if (step === 3) {\n    const totalResults = validatedRows.length;'
content = content.replace(validate_step_old, validate_step_new)

# 4. Remove Solute SMILES input from the Default Input View
# It's inside the Default Input view.
default_solute_input = r'''                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Solute SMILES <span className="text-destructive">\*</span></label>
                    <input
                      type="text"
                      value={soluteSmiles}
                      onChange={\(e\) => \{ setSoluteSmiles\(e\.target\.value\); setIsSampleLoaded\(false\); \}\}
                      placeholder="e\.g\. CC\(=O\)Nc1ccc\(O\)cc1"
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Solute Name <span className="font-normal text-muted-foreground">\(Optional\)</span></label>
                    <input
                      type="text"
                      value={soluteName}
                      onChange={\(e\) => setSoluteName\(e\.target\.value\)}
                      placeholder="e\.g\. Paracetamol"
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none transition-colors"
                    />
                  </div>'''
content = re.sub(default_solute_input, '', content, flags=re.DOTALL)

# 5. Fix the grid to have 1 column instead of 2 in default input view
content = content.replace('<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">', '<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">', 1)

with open('frontend/components/PredictionWizard.tsx', 'w') as f:
    f.write(content)
print("Done")
