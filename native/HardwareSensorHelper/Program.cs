using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Principal;
using System.Web.Script.Serialization;
using LibreHardwareMonitor.Hardware;

namespace HardwareSensorHelper
{
    internal sealed class UpdateVisitor : IVisitor
    {
        public void VisitComputer(IComputer computer) => computer.Traverse(this);
        public void VisitHardware(IHardware hardware)
        {
            hardware.Update();
            foreach (var sub in hardware.SubHardware) sub.Accept(this);
        }
        public void VisitSensor(ISensor sensor) { }
        public void VisitParameter(IParameter parameter) { }
    }

    internal static class Program
    {
        private static bool IsAdministrator()
        {
            try
            {
                using var identity = WindowsIdentity.GetCurrent();
                var principal = new WindowsPrincipal(identity);
                return principal.IsInRole(WindowsBuiltInRole.Administrator);
            }
            catch
            {
                return false;
            }
        }

        private static int Main(string[] args)
        {
            var isAdmin = IsAdministrator();
            double? cpuTemp = null;
            var cpuCoreTemps = new List<double>();
            double? cpuClock = null;
            double? cpuLoad = null;
            string gpuName = null;
            double? gpuTemp = null;
            string motherboardName = null;
            var fans = new List<Dictionary<string, object>>();
            var diskTemps = new List<Dictionary<string, object>>();
            string note = null;

            Computer computer = null;
            try
            {
                computer = new Computer
                {
                    IsCpuEnabled = true,
                    IsGpuEnabled = true,
                    IsMotherboardEnabled = true,
                    IsControllerEnabled = true,
                    IsStorageEnabled = true
                };
                computer.Open();
                computer.Accept(new UpdateVisitor());

                var cpuClocks = new List<double>();
                foreach (var hw in computer.Hardware)
                {
                    if (hw.HardwareType == HardwareType.Motherboard)
                    {
                        motherboardName = hw.Name;
                        CollectFans(hw, fans);
                    }
                    else if (hw.HardwareType == HardwareType.Cpu)
                    {
                        foreach (var sensor in hw.Sensors)
                        {
                            if (!sensor.Value.HasValue) continue;
                            var val = Math.Round(sensor.Value.Value, 1);
                            if (sensor.SensorType == SensorType.Temperature && val > 5 && val < 125)
                            {
                                var name = sensor.Name ?? "";
                                if (name.IndexOf("Package", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                    name.IndexOf("Tctl", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                    name.IndexOf("Tdie", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                    name.IndexOf("Core Average", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    cpuTemp = val;
                                }
                                else if (name.IndexOf("Core", StringComparison.OrdinalIgnoreCase) >= 0 &&
                                         name.IndexOf("Distance", StringComparison.OrdinalIgnoreCase) < 0)
                                {
                                    cpuCoreTemps.Add(val);
                                }
                            }
                            else if (sensor.SensorType == SensorType.Clock && val > 100 && val < 9000)
                            {
                                var name = sensor.Name ?? "";
                                if (name.IndexOf("Bus", StringComparison.OrdinalIgnoreCase) < 0)
                                {
                                    cpuClocks.Add(val);
                                }
                            }
                            else if (sensor.SensorType == SensorType.Load &&
                                     (sensor.Name ?? "").IndexOf("Total", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                cpuLoad = val;
                            }
                        }
                    }
                    else if (hw.HardwareType == HardwareType.GpuNvidia ||
                             hw.HardwareType == HardwareType.GpuAmd ||
                             hw.HardwareType == HardwareType.GpuIntel)
                    {
                        if (string.IsNullOrEmpty(gpuName)) gpuName = hw.Name;
                        foreach (var sensor in hw.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Temperature && sensor.Value.HasValue && sensor.Value.Value > 5 && sensor.Value.Value < 125)
                            {
                                if (!gpuTemp.HasValue || (sensor.Name ?? "").IndexOf("Core", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    gpuTemp = Math.Round(sensor.Value.Value, 1);
                                    gpuName = hw.Name;
                                }
                            }
                        }
                    }
                    else if (hw.HardwareType == HardwareType.Storage)
                    {
                        double? dTemp = null;
                        double? dWear = null;
                        foreach (var sensor in hw.Sensors)
                        {
                            if (!sensor.Value.HasValue) continue;
                            if (sensor.SensorType == SensorType.Temperature && sensor.Value.Value > 5 && sensor.Value.Value < 110)
                            {
                                if (!dTemp.HasValue) dTemp = Math.Round(sensor.Value.Value, 1);
                            }
                            else if (sensor.SensorType == SensorType.Level)
                            {
                                var n = sensor.Name ?? "";
                                if (n.IndexOf("Remaining", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    dWear = Math.Round(Math.Max(0, 100 - sensor.Value.Value), 1);
                                }
                                else if (n.IndexOf("Wear", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                         n.IndexOf("Used", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    dWear = Math.Round(sensor.Value.Value, 1);
                                }
                            }
                        }
                        diskTemps.Add(new Dictionary<string, object>
                        {
                            ["name"] = hw.Name,
                            ["tempC"] = dTemp,
                            ["wearPercent"] = dWear
                        });
                    }
                }

                if (!cpuTemp.HasValue && cpuCoreTemps.Count > 0)
                {
                    cpuTemp = Math.Round(cpuCoreTemps.Max(), 1);
                }
                if (cpuClocks.Count > 0)
                {
                    cpuClock = Math.Round(cpuClocks.Average(), 0);
                }
                if (!cpuTemp.HasValue && !isAdmin)
                {
                    note = "Run Trust Key Windows Repair as Administrator to unlock direct CPU temperature sensors.";
                }
            }
            catch (Exception ex)
            {
                note = "Hardware sensor probe warning: " + ex.Message;
            }
            finally
            {
                try { computer?.Close(); } catch { }
            }

            var payload = new Dictionary<string, object>
            {
                ["requiresAdmin"] = !isAdmin,
                ["cpuTempC"] = cpuTemp,
                ["cpuCoreTemps"] = cpuCoreTemps,
                ["cpuClockMHz"] = cpuClock,
                ["cpuLoadPercent"] = cpuLoad,
                ["gpuName"] = gpuName,
                ["gpuTempC"] = gpuTemp,
                ["motherboardName"] = motherboardName,
                ["fans"] = fans,
                ["diskTemps"] = diskTemps,
                ["note"] = note
            };

            var serializer = new JavaScriptSerializer();
            Console.OutputEncoding = System.Text.Encoding.UTF8;
            Console.WriteLine(serializer.Serialize(payload));
            return 0;
        }

        private static void CollectFans(IHardware hw, List<Dictionary<string, object>> fans)
        {
            foreach (var sensor in hw.Sensors)
            {
                if (sensor.SensorType == SensorType.Fan && sensor.Value.HasValue && sensor.Value.Value > 0)
                {
                    fans.Add(new Dictionary<string, object>
                    {
                        ["name"] = sensor.Name,
                        ["rpm"] = (int)Math.Round(sensor.Value.Value)
                    });
                }
            }
            foreach (var sub in hw.SubHardware)
            {
                CollectFans(sub, fans);
            }
        }
    }
}
