self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    const { validateStructure } = await import('./qrdaStructure')
    self.postMessage(validateStructure(data))
  } catch {
    self.postMessage({ errors: ['Unable to complete XML validation. Check the file format.'], warnings: [] })
  }
}
