export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          after: Json | null
          before: Json | null
          created_at: string
          id: string
          record_id: string
          table_name: string
          user_id: string | null
        }
        Insert: {
          action: string
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          record_id: string
          table_name: string
          user_id?: string | null
        }
        Update: {
          action?: string
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          record_id?: string
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      cities: {
        Row: {
          company_id: string
          country: string
          created_at: string
          external_keys: Json
          human_driver: boolean
          id: string
          latitude: number | null
          launch_date: string | null
          longitude: number | null
          metro_area: string | null
          name: string
          notes: string | null
          program_id: string | null
          public_access_date: string | null
          service_area_geojson: Json | null
          service_area_sq_mi: number | null
          status: string
          status_as_of: string | null
          status_source_id: string | null
          status_source_tier: string | null
          updated_at: string
        }
        Insert: {
          company_id: string
          country?: string
          created_at?: string
          external_keys?: Json
          human_driver?: boolean
          id?: string
          latitude?: number | null
          launch_date?: string | null
          longitude?: number | null
          metro_area?: string | null
          name: string
          notes?: string | null
          program_id?: string | null
          public_access_date?: string | null
          service_area_geojson?: Json | null
          service_area_sq_mi?: number | null
          status: string
          status_as_of?: string | null
          status_source_id?: string | null
          status_source_tier?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          country?: string
          created_at?: string
          external_keys?: Json
          human_driver?: boolean
          id?: string
          latitude?: number | null
          launch_date?: string | null
          longitude?: number | null
          metro_area?: string | null
          name?: string
          notes?: string | null
          program_id?: string | null
          public_access_date?: string | null
          service_area_geojson?: Json | null
          service_area_sq_mi?: number | null
          status?: string
          status_as_of?: string | null
          status_source_id?: string | null
          status_source_tier?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cities_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cities_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "operator_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          created_at: string
          display_name: string
          founded_year: number | null
          hq_country: string | null
          id: string
          ownership: string | null
          parent_company: string | null
          slug: string
          status_summary: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name: string
          founded_year?: number | null
          hq_country?: string | null
          id?: string
          ownership?: string | null
          parent_company?: string | null
          slug: string
          status_summary?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          founded_year?: number | null
          hq_country?: string | null
          id?: string
          ownership?: string | null
          parent_company?: string | null
          slug?: string
          status_summary?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      competitor_snapshots: {
        Row: {
          autonomous_miles_cumulative: number | null
          cities_operating_total: number | null
          cities_serving_public: number | null
          created_at: string
          cumulative_rides: number | null
          disclosure_quality: string
          funding_total_usd: number | null
          id: string
          implied_valuation_usd: number | null
          notes: string | null
          program_id: string
          snapshot_date: string
          source_id: string | null
          supervision: string | null
          updated_at: string
          vehicle_count: number | null
          weekly_rides: number | null
        }
        Insert: {
          autonomous_miles_cumulative?: number | null
          cities_operating_total?: number | null
          cities_serving_public?: number | null
          created_at?: string
          cumulative_rides?: number | null
          disclosure_quality?: string
          funding_total_usd?: number | null
          id?: string
          implied_valuation_usd?: number | null
          notes?: string | null
          program_id: string
          snapshot_date: string
          source_id?: string | null
          supervision?: string | null
          updated_at?: string
          vehicle_count?: number | null
          weekly_rides?: number | null
        }
        Update: {
          autonomous_miles_cumulative?: number | null
          cities_operating_total?: number | null
          cities_serving_public?: number | null
          created_at?: string
          cumulative_rides?: number | null
          disclosure_quality?: string
          funding_total_usd?: number | null
          id?: string
          implied_valuation_usd?: number | null
          notes?: string | null
          program_id?: string
          snapshot_date?: string
          source_id?: string | null
          supervision?: string | null
          updated_at?: string
          vehicle_count?: number | null
          weekly_rides?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_snapshots_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "operator_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_snapshots_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      disclosed_metrics: {
        Row: {
          as_of: string
          attribution: string
          company_id: string
          created_at: string
          id: string
          metric: string
          notes: string | null
          scope: string
          source_id: string | null
          source_tier: string
          stated_by: string | null
          updated_at: string
          value: number
        }
        Insert: {
          as_of: string
          attribution?: string
          company_id: string
          created_at?: string
          id?: string
          metric: string
          notes?: string | null
          scope?: string
          source_id?: string | null
          source_tier?: string
          stated_by?: string | null
          updated_at?: string
          value: number
        }
        Update: {
          as_of?: string
          attribution?: string
          company_id?: string
          created_at?: string
          id?: string
          metric?: string
          notes?: string | null
          scope?: string
          source_id?: string | null
          source_tier?: string
          stated_by?: string | null
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "disclosed_metrics_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disclosed_metrics_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      earnings_events: {
        Row: {
          accession_number: string | null
          company_id: string
          created_at: string
          error: string | null
          event_date: string
          event_type: string
          extraction_chunks: number | null
          extraction_input_tokens: number | null
          extraction_model: string | null
          extraction_output_tokens: number | null
          extraction_version: number | null
          fiscal_period: string
          id: string
          mentions_dropped: number | null
          processed_at: string | null
          processing_status: string
          source_id: string | null
          storage_key: string | null
          subject_company_id: string
          updated_at: string
        }
        Insert: {
          accession_number?: string | null
          company_id: string
          created_at?: string
          error?: string | null
          event_date: string
          event_type: string
          extraction_chunks?: number | null
          extraction_input_tokens?: number | null
          extraction_model?: string | null
          extraction_output_tokens?: number | null
          extraction_version?: number | null
          fiscal_period: string
          id?: string
          mentions_dropped?: number | null
          processed_at?: string | null
          processing_status?: string
          source_id?: string | null
          storage_key?: string | null
          subject_company_id: string
          updated_at?: string
        }
        Update: {
          accession_number?: string | null
          company_id?: string
          created_at?: string
          error?: string | null
          event_date?: string
          event_type?: string
          extraction_chunks?: number | null
          extraction_input_tokens?: number | null
          extraction_model?: string | null
          extraction_output_tokens?: number | null
          extraction_version?: number | null
          fiscal_period?: string
          id?: string
          mentions_dropped?: number | null
          processed_at?: string | null
          processing_status?: string
          source_id?: string | null
          storage_key?: string | null
          subject_company_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "earnings_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "earnings_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "earnings_events_subject_company_id_fkey"
            columns: ["subject_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_periods: {
        Row: {
          capex_usd: number | null
          company_id: string
          created_at: string
          fiscal_period: string
          id: string
          is_disclosed: boolean
          methodology_note: string | null
          operating_loss_usd: number | null
          opex_usd: number | null
          period_end: string
          period_start: string
          revenue_usd: number | null
          source_id: string | null
          updated_at: string
        }
        Insert: {
          capex_usd?: number | null
          company_id: string
          created_at?: string
          fiscal_period: string
          id?: string
          is_disclosed?: boolean
          methodology_note?: string | null
          operating_loss_usd?: number | null
          opex_usd?: number | null
          period_end: string
          period_start: string
          revenue_usd?: number | null
          source_id?: string | null
          updated_at?: string
        }
        Update: {
          capex_usd?: number | null
          company_id?: string
          created_at?: string
          fiscal_period?: string
          id?: string
          is_disclosed?: boolean
          methodology_note?: string | null
          operating_loss_usd?: number | null
          opex_usd?: number | null
          period_end?: string
          period_start?: string
          revenue_usd?: number | null
          source_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_periods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_periods_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_snapshots: {
        Row: {
          active_vehicle_count: number | null
          city_id: string | null
          company_id: string
          created_at: string
          id: string
          notes: string | null
          snapshot_date: string
          source_id: string | null
          vehicle_count: number
        }
        Insert: {
          active_vehicle_count?: number | null
          city_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          notes?: string | null
          snapshot_date: string
          source_id?: string | null
          vehicle_count: number
        }
        Update: {
          active_vehicle_count?: number | null
          city_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          snapshot_date?: string
          source_id?: string | null
          vehicle_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "fleet_snapshots_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_snapshots_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      job_runs: {
        Row: {
          created_at: string
          detail: string | null
          finished_at: string | null
          id: string
          job: string
          rows_changed: number | null
          rows_fetched: number | null
          started_at: string
          status: string
        }
        Insert: {
          created_at?: string
          detail?: string | null
          finished_at?: string | null
          id?: string
          job: string
          rows_changed?: number | null
          rows_fetched?: number | null
          started_at: string
          status: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          finished_at?: string | null
          id?: string
          job?: string
          rows_changed?: number | null
          rows_fetched?: number | null
          started_at?: string
          status?: string
        }
        Relationships: [
        ]
      }
      milestones: {
        Row: {
          body: string | null
          company_id: string
          created_at: string
          event_date: string
          headline: string
          id: string
          is_published: boolean
          kyle_annotation: string | null
          source_id: string | null
          tags: string[] | null
          updated_at: string
        }
        Insert: {
          body?: string | null
          company_id: string
          created_at?: string
          event_date: string
          headline: string
          id?: string
          is_published?: boolean
          kyle_annotation?: string | null
          source_id?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Update: {
          body?: string | null
          company_id?: string
          created_at?: string
          event_date?: string
          headline?: string
          id?: string
          is_published?: boolean
          kyle_annotation?: string | null
          source_id?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestones_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_program_roles: {
        Row: {
          company_id: string
          program_id: string
          role: string
        }
        Insert: {
          company_id: string
          program_id: string
          role: string
        }
        Update: {
          company_id?: string
          program_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_program_roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_program_roles_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "operator_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_programs: {
        Row: {
          created_at: string
          display_name: string
          id: string
          is_active: boolean
          lead_company_id: string
          slug: string
          summary: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          is_active?: boolean
          lead_company_id: string
          slug: string
          summary?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          is_active?: boolean
          lead_company_id?: string
          slug?: string
          summary?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_programs_lead_company_id_fkey"
            columns: ["lead_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      proposed_changes: {
        Row: {
          applied_record_id: string | null
          company_id: string
          created_at: string
          gate_decision: string | null
          gate_reasons: string[]
          id: string
          model: string | null
          operation: string
          origin: string
          payload: Json
          quote_text: string | null
          reviewed_at: string | null
          second_model: string | null
          source_id: string
          status: string
          target_id: string | null
          target_table: string
          updated_at: string
        }
        Insert: {
          applied_record_id?: string | null
          company_id: string
          created_at?: string
          gate_decision?: string | null
          gate_reasons?: string[]
          id?: string
          model?: string | null
          operation: string
          origin: string
          payload: Json
          quote_text?: string | null
          reviewed_at?: string | null
          second_model?: string | null
          source_id: string
          status?: string
          target_id?: string | null
          target_table: string
          updated_at?: string
        }
        Update: {
          applied_record_id?: string | null
          company_id?: string
          created_at?: string
          gate_decision?: string | null
          gate_reasons?: string[]
          id?: string
          model?: string | null
          operation?: string
          origin?: string
          payload?: Json
          quote_text?: string | null
          reviewed_at?: string | null
          second_model?: string | null
          source_id?: string
          status?: string
          target_id?: string | null
          target_table?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposed_changes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposed_changes_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      public_changes: {
        Row: {
          as_of: string | null
          changed_at: string
          company_id: string | null
          earnings_event_id: string | null
          field: string
          hidden: boolean
          id: string
          kind: string
          new_value: string | null
          old_value: string | null
          program_id: string | null
          record_id: string
          source_id: string | null
          source_tier: string | null
          subject: string
          table_name: string
        }
        Insert: {
          as_of?: string | null
          changed_at?: string
          company_id?: string | null
          earnings_event_id?: string | null
          field: string
          hidden?: boolean
          id?: string
          kind: string
          new_value?: string | null
          old_value?: string | null
          program_id?: string | null
          record_id: string
          source_id?: string | null
          source_tier?: string | null
          subject: string
          table_name: string
        }
        Update: {
          as_of?: string | null
          changed_at?: string
          company_id?: string | null
          earnings_event_id?: string | null
          field?: string
          hidden?: boolean
          id?: string
          kind?: string
          new_value?: string | null
          old_value?: string | null
          program_id?: string | null
          record_id?: string
          source_id?: string | null
          source_tier?: string | null
          subject?: string
          table_name?: string
        }
        Relationships: []
      }
      ride_estimates: {
        Row: {
          avg_fare_usd: number | null
          city_id: string | null
          company_id: string
          confidence: string
          created_at: string
          id: string
          methodology_note: string | null
          passenger_miles: number | null
          passengers_carried: number | null
          period_end: string
          period_start: string
          program_id: string | null
          rides_per_week: number
          source_id: string | null
          tier: string | null
          trips_total: number | null
          vehicle_miles_traveled: number | null
          vmt_period_1: number | null
          vmt_period_2: number | null
          vmt_period_3: number | null
        }
        Insert: {
          avg_fare_usd?: number | null
          city_id?: string | null
          company_id: string
          confidence: string
          created_at?: string
          id?: string
          methodology_note?: string | null
          passenger_miles?: number | null
          passengers_carried?: number | null
          period_end: string
          period_start: string
          program_id?: string | null
          rides_per_week: number
          source_id?: string | null
          tier?: string | null
          trips_total?: number | null
          vehicle_miles_traveled?: number | null
          vmt_period_1?: number | null
          vmt_period_2?: number | null
          vmt_period_3?: number | null
        }
        Update: {
          avg_fare_usd?: number | null
          city_id?: string | null
          company_id?: string
          confidence?: string
          created_at?: string
          id?: string
          methodology_note?: string | null
          passenger_miles?: number | null
          passengers_carried?: number | null
          period_end?: string
          period_start?: string
          program_id?: string | null
          rides_per_week?: number
          source_id?: string | null
          tier?: string | null
          trips_total?: number | null
          vehicle_miles_traveled?: number | null
          vmt_period_1?: number | null
          vmt_period_2?: number | null
          vmt_period_3?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ride_estimates_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_estimates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_estimates_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "operator_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_estimates_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      site_content: {
        Row: {
          key: string
          markdown_body: string
          updated_at: string
        }
        Insert: {
          key: string
          markdown_body: string
          updated_at?: string
        }
        Update: {
          key?: string
          markdown_body?: string
          updated_at?: string
        }
        Relationships: []
      }
      sources: {
        Row: {
          content_hash: string | null
          created_at: string
          id: string
          published_at: string | null
          publisher: string
          scraped_at: string | null
          storage_key: string | null
          title: string
          url: string
        }
        Insert: {
          content_hash?: string | null
          created_at?: string
          id?: string
          published_at?: string | null
          publisher: string
          scraped_at?: string | null
          storage_key?: string | null
          title: string
          url: string
        }
        Update: {
          content_hash?: string | null
          created_at?: string
          id?: string
          published_at?: string | null
          publisher?: string
          scraped_at?: string | null
          storage_key?: string | null
          title?: string
          url?: string
        }
        Relationships: []
      }
      subscribe_attempts: {
        Row: {
          client_hash: string
          created_at: string
          id: string
        }
        Insert: {
          client_hash: string
          created_at?: string
          id?: string
        }
        Update: {
          client_hash?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      subscribers: {
        Row: {
          confirm_token: string
          confirmation_sent_at: string | null
          confirmed_at: string | null
          created_at: string
          email: string
          id: string
          source_path: string | null
          status: string
          unsubscribe_token: string
          unsubscribed_at: string | null
        }
        Insert: {
          confirm_token?: string
          confirmation_sent_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          email: string
          id?: string
          source_path?: string | null
          status?: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
        }
        Update: {
          confirm_token?: string
          confirmation_sent_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          email?: string
          id?: string
          source_path?: string | null
          status?: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
        }
        Relationships: []
      }
      vehicle_facts: {
        Row: {
          as_of: string
          bound: string
          created_at: string
          fact: string
          id: string
          is_estimate: boolean
          note: string | null
          quote_text: string | null
          source_id: string
          source_tier: string
          stated_by: string
          updated_at: string
          value: number
          vehicle_id: string
        }
        Insert: {
          as_of: string
          bound?: string
          created_at?: string
          fact: string
          id?: string
          is_estimate?: boolean
          note?: string | null
          quote_text?: string | null
          source_id: string
          source_tier: string
          stated_by: string
          updated_at?: string
          value: number
          vehicle_id: string
        }
        Update: {
          as_of?: string
          bound?: string
          created_at?: string
          fact?: string
          id?: string
          is_estimate?: boolean
          note?: string | null
          quote_text?: string | null
          source_id?: string
          source_tier?: string
          stated_by?: string
          updated_at?: string
          value?: number
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_facts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_facts_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          as_of: string | null
          base_vehicle: string | null
          company_id: string
          created_at: string
          driver_system: string | null
          id: string
          image_credit: string | null
          image_path: string | null
          is_published: boolean
          maker: string | null
          name: string
          program_id: string | null
          slug: string
          sort_order: number
          source_id: string | null
          source_tier: string | null
          status: string
          summary: string | null
          updated_at: string
        }
        Insert: {
          as_of?: string | null
          base_vehicle?: string | null
          company_id: string
          created_at?: string
          driver_system?: string | null
          id?: string
          image_credit?: string | null
          image_path?: string | null
          is_published?: boolean
          maker?: string | null
          name: string
          program_id?: string | null
          slug: string
          sort_order?: number
          source_id?: string | null
          source_tier?: string | null
          status: string
          summary?: string | null
          updated_at?: string
        }
        Update: {
          as_of?: string | null
          base_vehicle?: string | null
          company_id?: string
          created_at?: string
          driver_system?: string | null
          id?: string
          image_credit?: string | null
          image_path?: string | null
          is_published?: boolean
          maker?: string | null
          name?: string
          program_id?: string | null
          slug?: string
          sort_order?: number
          source_id?: string | null
          source_tier?: string | null
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "operator_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      waymo_mentions: {
        Row: {
          auto_approved_at: string | null
          confidence: string
          created_at: string
          disclosed_metric_id: string | null
          earnings_event_id: string
          extracted_metric: Json | null
          id: string
          kyle_annotation: string | null
          mention_type: string
          page_or_timestamp: string | null
          quote_text: string
          review_status: string
          speaker: string | null
          subject_company_id: string | null
          updated_at: string
        }
        Insert: {
          auto_approved_at?: string | null
          confidence: string
          created_at?: string
          disclosed_metric_id?: string | null
          earnings_event_id: string
          extracted_metric?: Json | null
          id?: string
          kyle_annotation?: string | null
          mention_type: string
          page_or_timestamp?: string | null
          quote_text: string
          review_status?: string
          speaker?: string | null
          subject_company_id?: string | null
          updated_at?: string
        }
        Update: {
          auto_approved_at?: string | null
          confidence?: string
          created_at?: string
          disclosed_metric_id?: string | null
          earnings_event_id?: string
          extracted_metric?: Json | null
          id?: string
          kyle_annotation?: string | null
          mention_type?: string
          page_or_timestamp?: string | null
          quote_text?: string
          review_status?: string
          speaker?: string | null
          subject_company_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "waymo_mentions_disclosed_metric_id_fkey"
            columns: ["disclosed_metric_id"]
            isOneToOne: false
            referencedRelation: "disclosed_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waymo_mentions_earnings_event_id_fkey"
            columns: ["earnings_event_id"]
            isOneToOne: false
            referencedRelation: "earnings_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waymo_mentions_subject_company_id_fkey"
            columns: ["subject_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      approve_proposed_metric: {
        Args: { p_id: string; p_row: Json; p_expected_updated_at?: string }
        Returns: string
      }
      is_admin: { Args: never; Returns: boolean }
      public_change_number: { Args: { v: number }; Returns: string }
      public_source_checks: {
        Args: never
        Returns: {
          job: string
          last_success_at: string | null
          first_run_at: string | null
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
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
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
