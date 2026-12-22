# Legge un testo da stdin e lo restituisce letto ad alta voce, come WAV, su stdout.
# Usa le voci installate in Windows; se c'e' quella italiana, quella.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), (New-Object System.Text.UTF8Encoding($false)))
$text = $reader.ReadToEnd()
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice = $synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'it*' } | Select-Object -First 1
if (-not $voice) {
  [Console]::Error.WriteLine('Manca una voce italiana: Impostazioni, Data/ora e lingua, Voce, Aggiungi voci, Italiano.')
  exit 1
}
$synth.SelectVoice($voice.VoiceInfo.Name)
$synth.Rate = 1
$wav = New-Object System.IO.MemoryStream
$synth.SetOutputToWaveStream($wav)
$synth.Speak($text)
$synth.Dispose()
$out = [Console]::OpenStandardOutput()
$wav.WriteTo($out)
$out.Flush()
