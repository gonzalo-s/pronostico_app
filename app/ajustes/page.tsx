import { PushSettings } from '@/components/PushSettings'
import { ShareApp } from '@/components/ShareApp'
import { VersionSettings } from '@/components/VersionProvider'

export default function SettingsPage() {
  return (
    <>
      <h1 className="station-btn__name">Ajustes</h1>
      <PushSettings />
      <VersionSettings />
      <ShareApp />
    </>
  )
}
