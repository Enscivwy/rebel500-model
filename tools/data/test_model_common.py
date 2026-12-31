"""Plain-Python tests for the shared id, slug and frame rules. Run: python3 tools/data/test_model_common.py"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_common import assembly_code, assembly_kind, assembly_slug, fiche_group, finish_material, mm_box_to_m, part_id  # noqa: E402


class ModelCommonTest(unittest.TestCase):
    def test_part_id_is_stable_and_short(self):
        self.assertEqual(part_id('Axle distance collar'), part_id('Axle distance collar'))
        self.assertNotEqual(part_id('Cam plug'), part_id('Cam plug.001'))
        self.assertRegex(part_id('Fuel tank • formed shell'), r'^p[0-9a-f]{10}$')

    def test_slugs_and_codes(self):
        self.assertEqual(assembly_slug('01  Front wheel'), '01-front-wheel')
        self.assertEqual(assembly_slug('29  EVAP • 50 state'), '29-evap-50-state')
        self.assertEqual(assembly_code('E02i  Spark plugs and caps'), ('E02i', 'Spark plugs and caps'))
        self.assertEqual(assembly_kind('E15  Crankcase and sump'), 'engine')
        self.assertEqual(assembly_kind('11  Main frame'), 'chassis')
        with self.assertRaises(ValueError):
            assembly_slug('••')

    def test_frame_and_finishes(self):
        self.assertEqual(mm_box_to_m([0, -10, 5, 100, 20, 50]), [0.0, 0.005, -0.02, 0.1, 0.05, 0.01])
        self.assertEqual(fiche_group('F-14 / 5'), 'F-14')
        steel = finish_material('steel')
        self.assertTrue(steel['doubleSided'])
        self.assertEqual(steel['pbrMetallicRoughness']['metallicFactor'], .85)
        self.assertEqual(finish_material('unknown')['name'], 'unknown')


if __name__ == '__main__':
    unittest.main()
