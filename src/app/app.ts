import { ChangeDetectionStrategy, Component } from '@angular/core'
import { RouterOutlet } from '@angular/router'

import { HealthStatus } from './components/health-status/health-status'
import { ThemeSwitch } from './components/theme-switch/theme-switch'

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterOutlet, ThemeSwitch, HealthStatus],
})
export class App {}
