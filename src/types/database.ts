export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      apartments: {
        Row: {
          bhk: string
          builder: string
          created_at: string
          id: string
          lat: number
          lng: number
          location: unknown | null
          micro_market_id: string | null
          name: string
          notes: string
          oc_checked_on: string | null
          oc_evidence_url: string
          oc_status: Database["public"]["Enums"]["oc_status"]
          possession_year: number
          price_cr: number | null
          rera_id: string
          sqft: number | null
          status: Database["public"]["Enums"]["apartment_status"]
          updated_at: string
          user_id: string
          water_source: Database["public"]["Enums"]["water_source"]
        }
        Insert: {
          bhk: string
          builder: string
          created_at?: string
          id?: string
          lat: number
          lng: number
          location?: unknown | null
          micro_market_id?: string | null
          name: string
          notes?: string
          oc_checked_on?: string | null
          oc_evidence_url?: string
          oc_status?: Database["public"]["Enums"]["oc_status"]
          possession_year: number
          price_cr?: number | null
          rera_id?: string
          sqft?: number | null
          status?: Database["public"]["Enums"]["apartment_status"]
          updated_at?: string
          user_id?: string
          water_source?: Database["public"]["Enums"]["water_source"]
        }
        Update: {
          bhk?: string
          builder?: string
          created_at?: string
          id?: string
          lat?: number
          lng?: number
          location?: unknown | null
          micro_market_id?: string | null
          name?: string
          notes?: string
          oc_checked_on?: string | null
          oc_evidence_url?: string
          oc_status?: Database["public"]["Enums"]["oc_status"]
          possession_year?: number
          price_cr?: number | null
          rera_id?: string
          sqft?: number | null
          status?: Database["public"]["Enums"]["apartment_status"]
          updated_at?: string
          user_id?: string
          water_source?: Database["public"]["Enums"]["water_source"]
        }
        Relationships: [
          {
            foreignKeyName: "apartments_micro_market_id_fkey"
            columns: ["micro_market_id"]
            isOneToOne: false
            referencedRelation: "micro_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      indicator_values: {
        Row: {
          as_of: string
          attribution: string
          indicator: string
          method: string
          micro_market_id: string
          source: string
          unit: string
          updated_at: string
          value: number
        }
        Insert: {
          as_of: string
          attribution?: string
          indicator: string
          method?: string
          micro_market_id: string
          source: string
          unit: string
          updated_at?: string
          value: number
        }
        Update: {
          as_of?: string
          attribution?: string
          indicator?: string
          method?: string
          micro_market_id?: string
          source?: string
          unit?: string
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "indicator_values_micro_market_id_fkey"
            columns: ["micro_market_id"]
            isOneToOne: false
            referencedRelation: "micro_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      market_notes: {
        Row: {
          market_id: string
          note: string
          updated_at: string
          user_id: string
          verdict: Database["public"]["Enums"]["market_verdict"]
        }
        Insert: {
          market_id: string
          note?: string
          updated_at?: string
          user_id?: string
          verdict?: Database["public"]["Enums"]["market_verdict"]
        }
        Update: {
          market_id?: string
          note?: string
          updated_at?: string
          user_id?: string
          verdict?: Database["public"]["Enums"]["market_verdict"]
        }
        Relationships: [
          {
            foreignKeyName: "market_notes_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "micro_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      micro_markets: {
        Row: {
          avg_aqi: number | null
          boundary: unknown
          boundary_as_of: string | null
          boundary_geojson: Json | null
          boundary_source: string
          boundary_units: string[]
          bwssb_cauvery_pct: number | null
          center: unknown
          center_lat: number | null
          center_lng: number | null
          civic_notes: string
          data_as_of: string | null
          data_source: string
          flood_risk: Database["public"]["Enums"]["flood_risk"] | null
          id: string
          median_price_per_sqft: number | null
          metro_access: string
          name: string
          score_commute: number
          score_green_aqi: number
          score_provenance: Json
          score_safety: number
          score_social_infra: number
          score_water_civic: number
          summary: string
          updated_at: string
          zone: string
        }
        Insert: {
          avg_aqi?: number | null
          boundary: unknown
          boundary_as_of?: string | null
          boundary_geojson?: Json | null
          boundary_source?: string
          boundary_units?: string[]
          bwssb_cauvery_pct?: number | null
          center: unknown
          center_lat?: number | null
          center_lng?: number | null
          civic_notes?: string
          data_as_of?: string | null
          data_source?: string
          flood_risk?: Database["public"]["Enums"]["flood_risk"] | null
          id: string
          median_price_per_sqft?: number | null
          metro_access?: string
          name: string
          score_commute: number
          score_green_aqi: number
          score_provenance?: Json
          score_safety: number
          score_social_infra: number
          score_water_civic: number
          summary?: string
          updated_at?: string
          zone: string
        }
        Update: {
          avg_aqi?: number | null
          boundary?: unknown
          boundary_as_of?: string | null
          boundary_geojson?: Json | null
          boundary_source?: string
          boundary_units?: string[]
          bwssb_cauvery_pct?: number | null
          center?: unknown
          center_lat?: number | null
          center_lng?: number | null
          civic_notes?: string
          data_as_of?: string | null
          data_source?: string
          flood_risk?: Database["public"]["Enums"]["flood_risk"] | null
          id?: string
          median_price_per_sqft?: number | null
          metro_access?: string
          name?: string
          score_commute?: number
          score_green_aqi?: number
          score_provenance?: Json
          score_safety?: number
          score_social_infra?: number
          score_water_civic?: number
          summary?: string
          updated_at?: string
          zone?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          address: string
          approving_authority: string
          as_of: string
          completion_applied_on: string | null
          district: string
          lat: number | null
          lng: number | null
          location: unknown | null
          micro_market_id: string | null
          name: string
          oc_date: string | null
          oc_received: boolean | null
          pin_code: string | null
          portal_id: number | null
          project_type: string
          promoter: string
          proposed_completion: string | null
          rera_id: string
          source: string
          taluk: string
          total_units: number | null
          updated_at: string
        }
        Insert: {
          address?: string
          approving_authority?: string
          as_of: string
          completion_applied_on?: string | null
          district?: string
          lat?: number | null
          lng?: number | null
          location?: unknown | null
          micro_market_id?: string | null
          name: string
          oc_date?: string | null
          oc_received?: boolean | null
          pin_code?: string | null
          portal_id?: number | null
          project_type: string
          promoter?: string
          proposed_completion?: string | null
          rera_id: string
          source?: string
          taluk?: string
          total_units?: number | null
          updated_at?: string
        }
        Update: {
          address?: string
          approving_authority?: string
          as_of?: string
          completion_applied_on?: string | null
          district?: string
          lat?: number | null
          lng?: number | null
          location?: unknown | null
          micro_market_id?: string | null
          name?: string
          oc_date?: string | null
          oc_received?: boolean | null
          pin_code?: string | null
          portal_id?: number | null
          project_type?: string
          promoter?: string
          proposed_completion?: string | null
          rera_id?: string
          source?: string
          taluk?: string
          total_units?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_micro_market_id_fkey"
            columns: ["micro_market_id"]
            isOneToOne: false
            referencedRelation: "micro_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      site_visit_logs: {
        Row: {
          apartment_id: string
          created_at: string
          id: string
          observations: string
          peak_traffic_mins: number | null
          sunlight_ventilation_rating: number | null
          user_id: string
          visited_on: string
          water_pressure_rating: number | null
        }
        Insert: {
          apartment_id: string
          created_at?: string
          id?: string
          observations?: string
          peak_traffic_mins?: number | null
          sunlight_ventilation_rating?: number | null
          user_id?: string
          visited_on?: string
          water_pressure_rating?: number | null
        }
        Update: {
          apartment_id?: string
          created_at?: string
          id?: string
          observations?: string
          peak_traffic_mins?: number | null
          sunlight_ventilation_rating?: number | null
          user_id?: string
          visited_on?: string
          water_pressure_rating?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "site_visit_logs_apartment_fk"
            columns: ["apartment_id", "user_id"]
            isOneToOne: false
            referencedRelation: "apartments"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      weight_profiles: {
        Row: {
          updated_at: string
          user_id: string
          w_commute: number
          w_green_aqi: number
          w_safety: number
          w_social_infra: number
          w_water_civic: number
        }
        Insert: {
          updated_at?: string
          user_id?: string
          w_commute?: number
          w_green_aqi?: number
          w_safety?: number
          w_social_infra?: number
          w_water_civic?: number
        }
        Update: {
          updated_at?: string
          user_id?: string
          w_commute?: number
          w_green_aqi?: number
          w_safety?: number
          w_social_infra?: number
          w_water_civic?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apartments_near: {
        Args: { p_lat: number; p_lng: number; p_radius_m?: number }
        Returns: {
          id: string
          name: string
          micro_market_id: string
          lat: number
          lng: number
          distance_m: number
        }[]
      }
      apply_micro_market_boundaries: {
        Args: { p_areas: Json; p_source: string; p_as_of: string }
        Returns: Json
      }
      micro_market_at: {
        Args: { p_lat: number; p_lng: number }
        Returns: string
      }
    }
    Enums: {
      apartment_status:
        | "Watching"
        | "Shortlisted"
        | "Site Visit"
        | "Negotiating"
        | "Archived"
      flood_risk: "Low" | "Moderate" | "Elevated"
      market_verdict: "Top Pick" | "Consider" | "Watchlist" | "Avoid"
      oc_status: "unknown" | "received" | "not_found"
      water_source:
        | "Unknown"
        | "Cauvery + Borewell"
        | "Cauvery Only"
        | "Borewell + Tanker"
        | "Tanker Dependent"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof Database },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof Database },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof Database }
  ? Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      apartment_status: [
        "Watching",
        "Shortlisted",
        "Site Visit",
        "Negotiating",
        "Archived",
      ],
      flood_risk: ["Low", "Moderate", "Elevated"],
      market_verdict: ["Top Pick", "Consider", "Watchlist", "Avoid"],
      oc_status: ["unknown", "received", "not_found"],
      water_source: [
        "Unknown",
        "Cauvery + Borewell",
        "Cauvery Only",
        "Borewell + Tanker",
        "Tanker Dependent",
      ],
    },
  },
} as const

