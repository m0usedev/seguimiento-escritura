# Mide la memoria y la CPU de todos los procesos de la aplicación, incluidos los de
# WebView2, y las compara con la tabla de consumo de docs/requisitos.md.
#
# Uso, con la aplicación ya abierta en la situación que se quiere medir:
#   powershell -ExecutionPolicy Bypass -File docs\medir-consumo.ps1 -Situacion bandeja
#   powershell -ExecutionPolicy Bypass -File docs\medir-consumo.ps1 -Situacion sesion
#   powershell -ExecutionPolicy Bypass -File docs\medir-consumo.ps1 -Situacion principal
#
# Memoria: espacio de trabajo privado, la cifra del Administrador de tareas.
# CPU: porcentaje sobre todo el equipo, contando todos sus núcleos.
param(
    [Parameter(Mandatory = $true)][ValidateSet('bandeja', 'sesion', 'principal')][string]$Situacion,
    [int]$Segundos = 60,
    # Solo la aplicación con este número de proceso. Sin él, todas las abiertas.
    [int]$Raiz = 0
)

$ErrorActionPreference = 'Stop'

$limites = @{
    # «0 %» se da por bueno por debajo de 0,1 %: es lo que el Administrador redondea a 0.
    bandeja = @{ Memoria = 20; Cpu = 0.1 }
    sesion  = @{ Memoria = 120; Cpu = 1 }
    # Con la ventana principal abierta: la fila «Panel abierto».
    principal = @{ Memoria = 300; Cpu = 1 }
}

# Devuelve los procesos de la aplicación y todos los que cuelgan de ellos.
function Get-ProcesosAplicacion {
    $todos = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CreationDate
    $encontrados = @($todos | Where-Object {
        if ($Raiz) { $_.ProcessId -eq $Raiz } else { $_.Name -eq 'seguimiento-escritura.exe' }
    })
    $pendientes = $encontrados
    while ($pendientes) {
        # Se compara la hora de creación porque Windows reutiliza los números de proceso.
        $hijos = foreach ($padre in $pendientes) {
            $todos | Where-Object {
                $_.ParentProcessId -eq $padre.ProcessId -and $_.CreationDate -ge $padre.CreationDate
            }
        }
        $pendientes = @($hijos | Where-Object { $_.ProcessId -notin $encontrados.ProcessId })
        $encontrados += $pendientes
    }
    $encontrados
}

# Devuelve los megas de memoria privada de cada proceso.
function Get-MemoriaPrivada($identificadores) {
    Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, Name, WorkingSetPrivate |
        Where-Object { $_.IDProcess -in $identificadores } |
        Select-Object @{ n = 'Id'; e = { $_.IDProcess } }, @{ n = 'MB'; e = { $_.WorkingSetPrivate / 1MB } }
}

# Suma los segundos de procesador gastados hasta ahora por cada proceso.
function Get-TiempoCpu($identificadores) {
    $tiempos = @{}
    foreach ($proceso in Get-Process -Id $identificadores -ErrorAction SilentlyContinue) {
        $tiempos[$proceso.Id] = $proceso.TotalProcessorTime.TotalSeconds
    }
    $tiempos
}

$procesos = @(Get-ProcesosAplicacion)
if (-not $procesos) { throw 'La aplicación no está abierta.' }

$identificadores = $procesos.ProcessId
$cpuInicial = Get-TiempoCpu $identificadores
$reloj = [Diagnostics.Stopwatch]::StartNew()
$muestras = @()
Write-Host "Midiendo $($procesos.Count) procesos durante $Segundos segundos..."

while ($reloj.Elapsed.TotalSeconds -lt $Segundos) {
    $detalle = @(Get-MemoriaPrivada $identificadores)
    $muestras += ($detalle | Measure-Object MB -Sum).Sum
    Start-Sleep -Seconds 5
}

$cpuFinal = Get-TiempoCpu $identificadores
$transcurrido = $reloj.Elapsed.TotalSeconds
$gastado = 0
foreach ($id in $cpuFinal.Keys) { $gastado += $cpuFinal[$id] - $cpuInicial[$id] }
$cpu = 100 * $gastado / $transcurrido / [Environment]::ProcessorCount
$memoria = $muestras | Measure-Object -Average -Maximum

# Si se abren o cierran procesos a mitad, la suma no es fiable.
$ahora = @(Get-ProcesosAplicacion).ProcessId
if (Compare-Object $identificadores $ahora) {
    Write-Warning 'Han cambiado los procesos durante la medición. Repítela.'
}

$procesos | ForEach-Object {
    $id = $_.ProcessId
    [pscustomobject]@{
        Proceso = $_.Name
        Id      = $id
        MB      = [math]::Round(($detalle | Where-Object Id -eq $id).MB, 1)
    }
} | Format-Table -AutoSize

$limite = $limites[$Situacion]
$cumpleMemoria = if ($memoria.Maximum -lt $limite.Memoria) { 'CUMPLE' } else { 'NO CUMPLE' }
$cumpleCpu = if ($cpu -lt $limite.Cpu) { 'CUMPLE' } else { 'NO CUMPLE' }
'Memoria: media {0:N1} MB, máximo {1:N1} MB, límite {2} MB: {3}' -f $memoria.Average, $memoria.Maximum, $limite.Memoria, $cumpleMemoria
'CPU:     media {0:N2} %, límite {1} %: {2}' -f $cpu, $limite.Cpu, $cumpleCpu
